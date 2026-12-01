const plural = new Intl.PluralRules('ru');

export function russianCount(count, {one, few, many}) {
  const form = plural.select(count);
  return `${count} ${form === 'one' ? one : form === 'few' ? few : many}`;
}
