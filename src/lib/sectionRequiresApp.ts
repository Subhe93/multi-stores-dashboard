// Builder palette rule for sections that belong to a store app (Namez
// Business phase 7, plans/namez-business/PHASE7-DESIGN.md, section 4.2).
//
// A section schema may carry an optional `requiresApp` key. Such a section is
// offered in the "Add section" dialog only while that app is both made
// available by the admin and switched on for the store. A schema without the
// field is offered exactly as before. Pure (no React, no fetch) so the node
// test runner can load it.

/** The part of a store-app row this rule reads (same shape as `MyStoreAppView`). */
export interface AppRowForSections {
  key: string;
  available: boolean;
  enabled: boolean;
}

/** The app a section schema depends on, or null when it depends on none. */
export function sectionRequiredApp(schema: object): string | null {
  const value = (schema as { requiresApp?: unknown }).requiresApp;
  return typeof value === 'string' && value ? value : null;
}

/** True when at least one schema of the list names an app (so the app list is worth fetching). */
export function anySectionRequiresApp(schemas: readonly object[]): boolean {
  return schemas.some((s) => sectionRequiredApp(s) !== null);
}

/**
 * Whether a schema may be listed for this store. While the app list is not
 * known yet (null), a schema that needs an app stays hidden; every other
 * schema is unaffected.
 */
export function sectionAppAllowed(schema: object, apps: readonly AppRowForSections[] | null | undefined): boolean {
  const required = sectionRequiredApp(schema);
  if (!required) return true;
  if (!apps) return false;
  const app = apps.find((a) => a.key === required);
  return !!app && app.available === true && app.enabled === true;
}
