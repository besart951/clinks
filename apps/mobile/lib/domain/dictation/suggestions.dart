// Only punctuation, case and Swiss spelling may be applied in a single tap.
// Any changed word or decimal value requires manual correction instead.
bool safeSuggestion(String source, String result) {
  String normalize(String value) =>
      RegExp(r'\d+(?:[.,:/]\d+)*|[\p{L}]+|[+%−-]', unicode: true)
          .allMatches(value.toLowerCase().replaceAll('ß', 'ss'))
          .map((m) => m[0])
          .join(' ');
  return result.trim().isNotEmpty && normalize(source) == normalize(result);
}
