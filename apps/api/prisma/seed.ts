/**
 * Phase 2 seed does not insert users or organizations.
 * Privileged platform admins are assigned through the audited role API after an operator account exists.
 * Later phases will insert reference data (countries, currencies, time zones).
 */
async function main(): Promise<void> {
  process.stdout.write('Phase 2 seed: no business records to insert.\n');
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown seed error';
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
