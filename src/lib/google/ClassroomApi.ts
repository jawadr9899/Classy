import { Config } from "../config";
import type { Course, Material } from "../types";
import { auth, AuthError } from "./AuthService";

const BASE_URL = "https://classroom.googleapis.com/v1/";

interface ClassroomCourse {
  id: string;
  name: string;
  section?: string;
  room?: string;
}

interface DriveFile {
  id: string;
  title: string;
  alternateLink: string;
}

interface ClassroomPost {
  id: string;
  title?: string;               // announcements have no title
  topicId?: string;
  updateTime: string;
  materials?: PostItem[];
}

interface Link { url: string; title?: string }

// In posts a Drive file is nested one level deeper than in student submissions.
interface PostItem { driveFile?: { driveFile: DriveFile }; link?: Link }

interface Submission {
  courseWorkId: string;
  updateTime: string;
  assignmentSubmission?: { attachments?: { driveFile?: DriveFile; link?: Link }[] };
}

// Teachers sometimes paste a Drive link instead of attaching the file. Turn it into a file we can download.
function fileFromLink(link?: Link): DriveFile | null {
if (!link || !/drive\.google\.com|docs\.google\.com\/(document|presentation|spreadsheets)/.test(link.url)) return null;
  const found = link.url.match(/\/d\/([\w-]+)|[?&]id=([\w-]+)/);
  const id = found?.[1] ?? found?.[2];
  return id ? { id, title: link.title ?? "Linked file", alternateLink: link.url } : null;
}

export class ClassroomApi {
  async courses(): Promise<Course[]> {
    if (Config.DEV_MOCK) return [];

    const found = await this.getAll<ClassroomCourse>(
      "courses?courseStates=ACTIVE&studentId=me",
      "courses",
    );

    return Promise.all(
      found.map(async (c) => ({
        id: c.id,
        name: c.name,
        section: c.section ?? c.room ?? "",
        teacher: await this.teacherOf(c.id),
      })),
    );
  }

  async materials(course: Course): Promise<Material[]> {
    if (Config.DEV_MOCK) return MOCK.materials(course);
  
    const id = course.id;
    const [topics, shared, assignments, announcements, submissions] = await Promise.all([
      this.getAll<{ topicId: string; name: string }>(`courses/${id}/topics`, "topic"),
      this.getAll<ClassroomPost>(`courses/${id}/courseWorkMaterials`, "courseWorkMaterial"),
      this.getAll<ClassroomPost>(`courses/${id}/courseWork`, "courseWork"),
      this.getAll<ClassroomPost>(`courses/${id}/announcements`, "announcements"),
      this.getAll<Submission>(`courses/${id}/courseWork/-/studentSubmissions?userId=me`, "studentSubmissions"),
    ]);
  
    const topicNames = new Map(topics.map((t) => [t.topicId, t.name]));
    const assignmentNames = new Map(assignments.map((a) => [a.id, a.title ?? "Assignment"]));
    const materials: Material[] = [];
  
    // The teacher's files.
    const fromTeacher = (posts: ClassroomPost[], noTopic: string) => {
      for (const post of posts) {
        for (const item of post.materials ?? []) {
          const file = item.driveFile?.driveFile ?? fileFromLink(item.link);
          if (!file) continue; // YouTube videos and forms have nothing to download
          const topic = topicNames.get(post.topicId ?? "") ?? noTopic;
          materials.push(this.toMaterial(course, post.id, file, post.updateTime, topic, "teacher"));
        }
      }
    };
    fromTeacher(shared, "No topic");
    fromTeacher(assignments, "No topic");
    fromTeacher(announcements, "Stream");
  
    // The student's own files (what they handed in), grouped under the assignment's name.
    for (const sub of submissions) {
      for (const item of sub.assignmentSubmission?.attachments ?? []) {
        const file = item.driveFile ?? fileFromLink(item.link);
        if (!file) continue;
        const topic = assignmentNames.get(sub.courseWorkId) ?? "Assignment";
        materials.push(this.toMaterial(course, sub.courseWorkId, file, sub.updateTime, topic, "me"));
      }
    }
    return materials;
  }

  private toMaterial(course: Course, postId: string, file: DriveFile, updated: string, topic: string, owner: "teacher" | "me"): Material {
    const google = file.alternateLink.match(/docs\.google\.com\/(document|presentation|spreadsheets)\/d\//);
    const extension = file.title.match(/\.([A-Za-z0-9]{1,5})$/)?.[1] ?? "";

    
    return {
       id: `${owner}-${postId}-${file.id}`,
      courseId: course.id,
      course: course.name,
      title: extension ? file.title.slice(0, -(extension.length + 1)) : file.title,
      type: google ? "PDF" : extension.toUpperCase() || "FILE",
      topic,
      updated,
      owner,
      url: google
        ? `https://www.googleapis.com/drive/v3/files/${file.id}/export?mimeType=application/pdf`
        : `https://www.googleapis.com/drive/v3/files/${file.id}?alt=media&supportsAllDrives=true`,
    };
  }

  private async teacherOf(courseId: string): Promise<string> {
    try {
      const teachers = await this.getAll<{ profile?: { name?: { fullName?: string } } }>(
        `courses/${courseId}/teachers`,
        "teachers",
      );
      return teachers[0]?.profile?.name?.fullName ?? "";
    } catch (problem) {
      if (problem instanceof AuthError) throw problem;
      return "";
    }
  }

  private async getAll<T>(path: string, key: string): Promise<T[]> {
    const items: T[] = [];
    let pageToken = "";

    do {
      const joiner = path.includes("?") ? "&" : "?";
      const next = pageToken ? `&pageToken=${pageToken}` : "";
      const page = await this.get<Record<string, any>>(`${path}${joiner}pageSize=100${next}`);

      items.push(...(page[key] ?? []));
      pageToken = page.nextPageToken ?? "";
    } while (pageToken);

    return items;
  }

  private async get<T>(path: string): Promise<T> {
    const token = await auth.getToken();
    const response = await fetch(BASE_URL + path, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (response.status === 401) throw new AuthError("Session expired");
    if (!response.ok) throw new Error(`Classroom said ${response.status}`);
    return response.json();
  }
}

export const api = new ClassroomApi();