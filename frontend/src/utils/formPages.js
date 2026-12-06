const MAX_WEIGHT_PER_PAGE = 10;

function fieldWeight(field) {
  let weight = field.type === 'info' ? 3 : ['textarea', 'time', 'select'].includes(field.type) ? 2 : 1;
  const labelLength = (field.label || '').length;
  if (labelLength > 120) weight += 2;
  else if (labelLength > 60) weight += 1;
  if (field.type === 'info' && (field.content || '').length > 250) weight += 1;
  return weight;
}

export function computeFormSections(fields = []) {
  const groups = [];
  for (const field of fields) {
    const previous = groups.at(-1);
    if (field.type === 'time' && previous?.length === 1 && previous[0].type === 'date') previous.push(field);
    else groups.push([field]);
  }
  const pages = [];
  let page = [];
  let weight = 0;
  for (const group of groups) {
    const groupWeight = group.reduce((sum, field) => sum + fieldWeight(field), 0);
    if (page.length && weight + groupWeight > MAX_WEIGHT_PER_PAGE) {
      pages.push(page);
      page = [];
      weight = 0;
    }
    page.push(...group);
    weight += groupWeight;
  }
  if (page.length) pages.push(page);
  return pages;
}
