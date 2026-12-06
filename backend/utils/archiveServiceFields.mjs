// Keep the question definition when it leaves the current form so previously
// submitted answers retain a readable label. Never renumber or reuse its key.
export function archiveRemovedFields(existing = [], current = [], archived = []) {
  const active = new Set(current.map(field => field.name));
  const history = new Map(archived.map(source => {
    const field = source.toObject ? source.toObject() : { ...source };
    return [field.name, field];
  }));
  for (const source of existing) {
    const field = source.toObject ? source.toObject() : { ...source };
    if (!active.has(field.name)) history.set(field.name, field);
  }
  return [...history.values()].filter(field => !active.has(field.name));
}
