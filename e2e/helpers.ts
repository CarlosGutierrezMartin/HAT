import { readFileSync } from "node:fs";
import { STATE_FILE } from "./global-setup.ts";

export interface E2eState {
  url: string;
  token: string;
  home: string;
}

export const state = (): E2eState => JSON.parse(readFileSync(STATE_FILE, "utf8")) as E2eState;
export const PROJECT = "p_demo0000000000";
export const withToken = (path: string) => `${state().url}${path}#token=${state().token}`;
