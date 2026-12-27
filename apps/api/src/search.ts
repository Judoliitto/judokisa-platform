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

/**
 * Whether text from a request can be given to the database, which refuses NUL, and is well-formed
 * Unicode, which only a JSON string can fail to be.
 */
export function isStorableText(text: string): boolean {
  return text.isWellFormed() && !text.includes("\0");
}

/** The SQL that folds a text column like `fold()` does. */
export function foldSql(column: string): string {
  return `translate(lower(${column}), '${FOLD_FROM}', '${FOLD_TO}')`;
}

/**
 * The SQL sort key for Finnish alphabetical order: å, ä, ö come after z. "{", "|" and "}" are
 * the characters after "z", so comparing byte by byte ("C" collation, the only one Aurora DSQL
 * has) gives it.
 */
export function finnishOrderSql(column: string): string {
  return `translate(lower(${column}), 'åäöÅÄÖ', '{|}{|}') COLLATE "C"`;
}
