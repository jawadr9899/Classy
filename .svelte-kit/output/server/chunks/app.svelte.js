import "./server.js";
import { a as save, i as remove, n as auth, o as Config, r as load, t as AuthError } from "./AuthService.js";
// src/lib/google/ClassroomApi.ts
var BASE_URL = "https://classroom.googleapis.com/v1/";
function fileFromLink(link) {
	if (!link || !/drive\.google\.com|docs\.google\.com\/(document|presentation|spreadsheets)/.test(link.url)) return null;
	const found = link.url.match(/\/d\/([\w-]+)|[?&]id=([\w-]+)/);
	const id = found?.[1] ?? found?.[2];
	return id ? {
		id,
		title: link.title ?? "Linked file",
		alternateLink: link.url
	} : null;
}
var ClassroomApi = class {
	async courses() {
		if (Config.DEV_MOCK) return [];
		const found = await this.getAll("courses?courseStates=ACTIVE&studentId=me", "courses");
		return Promise.all(found.map(async (c) => ({
			id: c.id,
			name: c.name,
			section: c.section ?? c.room ?? "",
			teacher: await this.teacherOf(c.id)
		})));
	}
	async materials(course) {
		if (Config.DEV_MOCK) return MOCK.materials(course);
		const id = course.id;
		const [topics, shared, assignments, announcements, submissions] = await Promise.all([
			this.getAll(`courses/${id}/topics`, "topic"),
			this.getAll(`courses/${id}/courseWorkMaterials`, "courseWorkMaterial"),
			this.getAll(`courses/${id}/courseWork`, "courseWork"),
			this.getAll(`courses/${id}/announcements`, "announcements"),
			this.getAll(`courses/${id}/courseWork/-/studentSubmissions?userId=me`, "studentSubmissions")
		]);
		const topicNames = new Map(topics.map((t) => [t.topicId, t.name]));
		const assignmentNames = new Map(assignments.map((a) => [a.id, a.title ?? "Assignment"]));
		const materials = [];
		const fromTeacher = (posts, noTopic) => {
			for (const post of posts) for (const item of post.materials ?? []) {
				const file = item.driveFile?.driveFile ?? fileFromLink(item.link);
				if (!file) continue;
				const topic = topicNames.get(post.topicId ?? "") ?? noTopic;
				materials.push(this.toMaterial(course, post.id, file, post.updateTime, topic, "teacher"));
			}
		};
		fromTeacher(shared, "No topic");
		fromTeacher(assignments, "No topic");
		fromTeacher(announcements, "Stream");
		for (const sub of submissions) for (const item of sub.assignmentSubmission?.attachments ?? []) {
			const file = item.driveFile ?? fileFromLink(item.link);
			if (!file) continue;
			const topic = assignmentNames.get(sub.courseWorkId) ?? "Assignment";
			materials.push(this.toMaterial(course, sub.courseWorkId, file, sub.updateTime, topic, "me"));
		}
		return materials;
	}
	toMaterial(course, postId, file, updated, topic, owner) {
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
			url: google ? `https://www.googleapis.com/drive/v3/files/${file.id}/export?mimeType=application/pdf` : `https://www.googleapis.com/drive/v3/files/${file.id}?alt=media&supportsAllDrives=true`
		};
	}
	async teacherOf(courseId) {
		try {
			return (await this.getAll(`courses/${courseId}/teachers`, "teachers"))[0]?.profile?.name?.fullName ?? "";
		} catch (problem) {
			if (problem instanceof AuthError) throw problem;
			return "";
		}
	}
	async getAll(path, key) {
		const items = [];
		let pageToken = "";
		do {
			const joiner = path.includes("?") ? "&" : "?";
			const next = pageToken ? `&pageToken=${pageToken}` : "";
			const page = await this.get(`${path}${joiner}pageSize=100${next}`);
			items.push(...page[key] ?? []);
			pageToken = page.nextPageToken ?? "";
		} while (pageToken);
		return items;
	}
	async get(path) {
		const token = await auth.getToken();
		const response = await fetch(BASE_URL + path, { headers: { Authorization: `Bearer ${token}` } });
		if (response.status === 401) throw new AuthError("Session expired");
		if (!response.ok) throw new Error(`Classroom said ${response.status}`);
		return response.json();
	}
};
var api = new ClassroomApi();
// src/lib/state/app.svelte.ts
var App = class {
	email = "";
	ready = false;
	busy = false;
	error = "";
	loading = "Loading your classes…";
	snapshot = null;
	get signedIn() {
		return this.email !== "";
	}
	get courses() {
		return this.snapshot?.courses ?? [];
	}
	get materials() {
		return this.snapshot?.materials ?? [];
	}
	async start() {
		this.email = await auth.restore();
		this.snapshot = await load("snapshot", null);
		this.ready = true;
		if (this.signedIn && !this.snapshot) await this.refresh();
	}
	async signIn(email) {
		try {
			await auth.login(email);
			this.email = email;
			this.error = "";
		} catch {
			this.error = "Sign-in failed. Check your email and try again.";
			return;
		}
		await this.refresh();
	}
	async signOut(reason = "") {
		await auth.logout();
		await remove("snapshot");
		this.email = "";
		this.snapshot = null;
		this.error = reason;
	}
	async refresh() {
		if (this.busy) return;
		this.busy = true;
		this.error = "";
		try {
			this.loading = "Loading your classes…";
			const courses = await api.courses();
			const pending = new Map(courses.map((c) => [c.id, c.name]));
			const showNext = () => {
				const [next] = pending.values();
				this.loading = next ? `Loading ${next}…` : "Almost done…";
			};
			showNext();
			const snapshot = {
				courses,
				materials: (await Promise.all(courses.map(async (course) => {
					const files = await api.materials(course);
					pending.delete(course.id);
					showNext();
					return files;
				}))).flat(),
				savedAt: Date.now()
			};
			await save("snapshot", snapshot);
			this.snapshot = snapshot;
		} catch (problem) {
			if (problem instanceof AuthError) await this.signOut("Your session expired. Please sign in again.");
			else this.error = "Couldn't refresh. Try again.";
		} finally {
			this.busy = false;
		}
	}
};
var app = new App();
export { app as t };

//# sourceMappingURL=app.svelte.js.map