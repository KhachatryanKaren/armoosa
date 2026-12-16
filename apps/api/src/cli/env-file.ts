/** Changes one value and keeps everything else in the file. The name must be there exactly once. */
export function replaceEnvValue(text: string, name: string, value: string): string {
  const line = new RegExp(`^${name}=.*$`, 'gm');
  if (text.match(line)?.length !== 1) {
    throw new Error(`${name} must be in the env file exactly once`);
  }
  return text.replace(line, () => `${name}="${value}"`);
}
