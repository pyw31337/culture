/**
 * Next.js router.push/replace and <Link> prepend the basePath ('/culture' in production)
 * themselves, but window.location.pathname already contains it. Passing the raw pathname to
 * the router therefore produced /culture/culture/ (a 404) when the search box was cleared.
 */
export const APP_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || '';

/** Removes the basePath prefix from a browser pathname so it can be given to the Next router. */
export function stripBasePath(pathname: string, basePath: string = APP_BASE_PATH): string {
    const path = pathname || '/';
    if (!basePath) return path;
    if (path === basePath) return '/';
    if (path.startsWith(`${basePath}/`)) return path.slice(basePath.length);
    return path;
}
