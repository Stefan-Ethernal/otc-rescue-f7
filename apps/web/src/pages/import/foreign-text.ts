/** Characters that nobody sees, among them those that turn the direction of the text after them. */
const INVISIBLE = /\p{Cf}/gu;

/** Text from a file with its invisible characters spelled out, so that it cannot look like something else. */
export function visibleText(text: string): string {
  return text.replaceAll(INVISIBLE, (character) => {
    const code = (character.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0');
    return `[U+${code}]`;
  });
}

/** The name of a file inside a sentence, which it cannot turn around: between U+2068 and U+2069. */
export function quotedName(file: File): string {
  return `“\u2068${visibleText(file.name)}\u2069”`;
}
