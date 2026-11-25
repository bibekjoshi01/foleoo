import type { Menu } from "../../shared/menu.js";
export type SaveResult = { ok: true } | { ok: false; message: string };
export type SaveMenu = (menu: Menu) => Promise<SaveResult>;
export type Notify = (message: string, kind?: "success" | "error") => void;
export interface EditorProps {
  menu: Menu;
  save: SaveMenu;
  notify: Notify;
  onDirtyChange: (value: boolean) => void;
  onGoPlan?: () => void;
}
