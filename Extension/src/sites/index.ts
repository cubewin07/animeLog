import type { DetectedShow } from "../shared/types";
import { anikotoAdapter } from "./anikoto";
import { genericAdapter } from "./generic";
import type { SiteAdapter } from "./types";

const ADAPTERS: SiteAdapter[] = [anikotoAdapter, genericAdapter];

export function selectAdapter(url: URL): SiteAdapter {
  return ADAPTERS.find((adapter) => adapter.matches(url)) || genericAdapter;
}

export function detectPage(doc: Document, rawUrl: string): DetectedShow {
  const url = new URL(rawUrl);
  return selectAdapter(url).read(doc, url);
}
