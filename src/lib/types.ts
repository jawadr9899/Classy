export interface Course {
  id: string;
  name: string;
  section: string; 
  teacher: string;
}

export interface Material {
  id: string;
  owner: "teacher" | "me";
  courseId: string;
  course: string;  
  title: string;
  type: string;    
  topic: string;   
  updated: string; 
  url: string;     
}


export interface Snapshot {
  courses: Course[];
  materials: Material[];
  savedAt: number;
}

export interface DownloadRecord {
  title: string;
  course: string;
  at: number;
}
