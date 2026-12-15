/** Gives a file made in the browser to the person, like a normal download. */
export function saveFile(bytes: Uint8Array<ArrayBuffer>, name: string): void {
  const url = URL.createObjectURL(new Blob([bytes]));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Some browsers start reading the file only after this function has ended.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
