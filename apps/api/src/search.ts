// Match the search text and database columns with the same case and accent folding.
// Include uppercase letters for databases with limited character classification.
// ADR-0003 excludes the unaccent extension.
const FOLD_FROM = "äöåáàâãéèêëíìîïóòôõúùûüýÿñçšžÄÖÅÁÀÂÃÉÈÊËÍÌÎÏÓÒÔÕÚÙÛÜÝŸÑÇŠŽ";
const FOLD_TO = "aoaaaaaeeeeiiiioooouuuuyyncszaoaaaaaeeeeiiiioooouuuuyyncsz";

export function fold(text: string): string {
  let folded = "";
  for (const char of text.toLowerCase()) {
    const at = FOLD_FROM.indexOf(char);
    folded += at === -1 ? char : FOLD_TO.charAt(at);
  }
  return folded;
}

/** The SQL that folds a text column like `fold()` does. */
export function foldSql(column: string): string {
  return `translate(lower(${column}), '${FOLD_FROM}', '${FOLD_TO}')`;
}
