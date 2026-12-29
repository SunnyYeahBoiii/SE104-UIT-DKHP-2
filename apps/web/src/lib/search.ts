/** Lower case, no Vietnamese accents: "Đại số" and "dai so" compare equal. */
export const foldText = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()

/** Every typed word must appear somewhere in the text, in any order. */
export const matchesSearch = (text: string, query: string) => {
  const haystack = foldText(text)
  return foldText(query)
    .split(/\s+/)
    .every((word) => haystack.includes(word))
}
