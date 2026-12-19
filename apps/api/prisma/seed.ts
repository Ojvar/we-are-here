/**
 * Phase 1 seed is intentionally empty of business data.
 * Later phases will insert reference data (countries, currencies, time zones).
 */
async function main(): Promise<void> {
  process.stdout.write('Phase 1 seed: no business records to insert.\n');
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown seed error';
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
