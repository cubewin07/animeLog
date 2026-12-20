import type { DetectedShow } from "../shared/types";

export interface SiteAdapter {
  readonly name: "anikoto" | "generic";
  matches(url: URL): boolean;
  read(doc: Document, url: URL): DetectedShow;
}
