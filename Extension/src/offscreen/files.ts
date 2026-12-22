/** Recordings are written to the browser's private file system (OPFS) until they're saved or discarded. */

const PREFIX = "animelog-clip-";

export const newClipName = () => `${PREFIX}${Date.now()}.bin`;

export async function deleteClipFile(name: string): Promise<void> {
  const dir = await navigator.storage.getDirectory();
  await dir.removeEntry(name).catch(() => {});
}

/** Recordings left behind when the browser closed: without their index in memory they can't be opened again. */
export async function deleteOldClips(): Promise<void> {
  const dir = (await navigator.storage.getDirectory()) as FileSystemDirectoryHandle & { keys(): AsyncIterable<string> };
  const names: string[] = [];
  for await (const name of dir.keys()) if (name.startsWith(PREFIX)) names.push(name);
  await Promise.all(names.map((name) => dir.removeEntry(name).catch(() => {})));
}
