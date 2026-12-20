import type { DetectedShow } from "../shared/types";
import { anikotoAdapter } from "./anikoto";
import { genericAdapter } from "./generic";
import type { SiteAdapter } from "./types";

const ADAPTERS: readonly SiteAdapter[] = [anikotoAdapter, genericAdapter];

export function detectPage(doc: Document, href: string): DetectedShow {
  const url = new URL(href);
  const adapter = ADAPTERS.find((a) => a.matches(url)) ?? genericAdapter;
  return adapter.read(doc, url);
}
