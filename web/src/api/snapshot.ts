/**
 * A static demo has no server. Every report the interface can ask for is saved as a file
 * beforehand, and a request is answered by reading the file with the same name.
 * The exporter and the browser both use snapshotPath, so they cannot disagree about names.
 * Keep this module free of browser and Node globals: both run it.
 */

/** The file holding the answer to an API request such as "/api/sales?start=2025-12-01&...". */
export function snapshotPath(url: string): string {
  const { pathname, searchParams } = new URL(url, 'http://snapshot.invalid');
  const report = pathname.replace(/^\/api\//, '');
  const choices = [...searchParams]
    .filter(([, value]) => value !== '')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}-${value}`)
    .join('_')
    .replace(/[^A-Za-z0-9._-]+/g, '-');
  return `snapshot/${report}/${choices || 'default'}.json`;
}

/** A fetch that answers API requests from the saved files, in the shape the server would use. */
export function createSnapshotFetch(baseUrl: string): typeof fetch {
  return async (input, init) => {
    const response = await fetch(`${baseUrl}${snapshotPath(String(input))}`, init);
    // A host may answer a missing file with its own page, so the type is checked too.
    if (response.ok && response.headers.get('content-type')?.includes('json')) return response;
    return Response.json(
      {
        error: {
          code: 'not_in_snapshot',
          message: 'This combination of filters is not in the demo. Change a filter or reset them.',
        },
      },
      { status: 404 },
    );
  };
}
