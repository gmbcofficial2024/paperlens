import type { VertexAccountRef } from "../shared/types";
import { importVertexAccount, storeVertexAccount, removeVertexAccount, type VertexAccount } from "../shared/vertex-account";

// Keep a newly imported CryptoKey in this options tab until the user saves.
export class VertexEditor {
  private readonly file: HTMLInputElement;
  private readonly choose: HTMLButtonElement;
  private readonly remove: HTMLButtonElement;
  private readonly label: HTMLElement;
  private readonly status: HTMLElement;
  private readonly help: HTMLElement;
  private readonly error: HTMLElement;
  private saved?: VertexAccountRef;
  private pending?: VertexAccount;
  private removed = false;
  private reading = false;
  private locked = true;

  constructor(
    document: Document,
    private readonly changed: () => void,
  ) {
    this.file = document.getElementById("vertex-json") as HTMLInputElement;
    this.choose = document.getElementById("vertex-choose-json") as HTMLButtonElement;
    this.remove = document.getElementById("vertex-remove-json") as HTMLButtonElement;
    this.label = document.getElementById("vertex-account")!;
    this.status = document.getElementById("vertex-json-status")!;
    this.help = document.getElementById("vertex-json-help")!;
    this.error = document.getElementById("vertex-json-error")!;
    this.choose.addEventListener("click", () => this.file.click());
    this.file.addEventListener("change", () => void this.readFile());
    this.remove.addEventListener("click", () => {
      if (this.pending) this.pending = undefined;
      else this.removed = !this.removed;
      this.error.textContent = "";
      this.changed();
    });
    this.setDisabled(true);
  }

  get busy(): boolean { return this.reading; }

  get reference(): VertexAccountRef | undefined {
    if (this.pending) return {id: this.pending.id, projectId: this.pending.projectId};
    return this.removed ? undefined : this.saved;
  }

  load(saved?: VertexAccountRef): void {
    this.saved = saved;
    this.pending = undefined;
    this.removed = false;
    this.error.textContent = "";
    this.setDisabled(false);
  }

  setDisabled(disabled: boolean): void {
    this.locked = disabled;
    this.file.disabled = this.choose.disabled = this.remove.disabled = disabled || this.reading;
  }

  private async readFile(): Promise<void> {
    const file = this.file.files?.[0];
    this.file.value = "";
    if (!file || this.locked || this.reading) return;
    this.reading = true;
    this.setDisabled(this.locked);
    this.error.textContent = "";
    this.changed();
    try {
      this.pending = await importVertexAccount(file);
      this.removed = false;
    } catch (error) {
      this.error.textContent = error instanceof Error ? error.message : "Could not import the service account.";
    } finally {
      this.reading = false;
      this.setDisabled(this.locked);
      this.changed();
    }
  }

  render(legacy: boolean): void {
    const ref = this.reference;
    const changed = !!this.pending || this.removed;
    this.label.textContent = ref ? ref.projectId + " / global" : "Service account JSON";
    this.choose.textContent = ref ? "Replace JSON" : "Choose JSON";
    this.remove.textContent = changed ? "Undo" : "Remove";
    this.remove.classList.toggle("hidden", !ref && !changed);
    this.help.classList.toggle("hidden", !ref);
    const state = this.reading || changed ? "changed" : ref || legacy ? "saved" : "empty";
    this.status.dataset.state = state;
    const label = this.reading ? "Checking" : this.pending ? "Ready" : this.removed ? "Will clear"
      : ref ? "Saved" : legacy ? "Legacy key" : "Not set";
    if (this.status.textContent !== label) this.status.textContent = label;
  }

  async stage(): Promise<void> {
    if (!this.pending) return;
    try {
      await storeVertexAccount(this.pending);
    } catch {
      throw new Error("Could not save the Vertex signing key in this browser profile.");
    }
  }

  async discardStaged(): Promise<void> {
    if (this.pending) await removeVertexAccount(this.pending.id);
  }
}
