import { auth, AuthError } from "../google/AuthService";
import { api } from "../google/ClassroomApi";
import { load, remove, save } from "../storage";
import type { Snapshot } from "../types";



class App {
  email = $state("");      
  ready = $state(false);   
  busy = $state(false);    
  error = $state("");
  loading = $state("Loading your classes…");
  
  snapshot = $state.raw<Snapshot | null>(null);

  get signedIn() { return this.email !== ""; }
  get courses() { return this.snapshot?.courses ?? []; }
  get materials() { return this.snapshot?.materials ?? []; }

  
  async start() {
    this.email = await auth.restore();
    this.snapshot = await load<Snapshot | null>("snapshot", null);
    this.ready = true;

    
    if (this.signedIn && !this.snapshot) await this.refresh();
  }

  async signIn(email: string) {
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
      
      // Remember which classes are still loading, so we can show their names.
      const pending = new Map(courses.map((c) => [c.id, c.name]));
      const showNext = () => {
        const [next] = pending.values();
        this.loading = next ? `Loading ${next}…` : "Almost done…";
      };
      showNext();
      
      // Get every class's files at the same time, updating the text as each one finishes.
      const lists = await Promise.all(
        courses.map(async (course) => {
          const files = await api.materials(course);
          pending.delete(course.id);
          showNext();
          return files;
        }),
      );
      const materials = lists.flat();
      const snapshot = { courses, materials, savedAt: Date.now() };
      await save("snapshot", snapshot);
      this.snapshot = snapshot;
    } catch (problem) {
      if (problem instanceof AuthError) {
        await this.signOut("Your session expired. Please sign in again.");
      } else {
        this.error = "Couldn't refresh. Try again.";
      }
    } finally {
      this.busy = false;
    }
  }
}

export const app = new App();
