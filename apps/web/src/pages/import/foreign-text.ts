/** Characters that turn the direction of the text after them. */
const TURNS = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

/** Text from a file without the characters that would let it look like something else. */
export function withoutTurns(text: string): string {
  return text.replaceAll(TURNS, '');
}

/** The name of a file inside a sentence, which it cannot turn around: between U+2068 and U+2069. */
export function quotedName(file: File): string {
  return `“\u2068${withoutTurns(file.name)}\u2069”`;
}
