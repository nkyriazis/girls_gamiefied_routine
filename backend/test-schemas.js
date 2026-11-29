const Ajv = require('ajv');
const fs = require('fs');
const path = require('path');

// Validates the shipped examples (data/exercises.example.json, what a new install starts from)
// and this install's own files when present (data.json and exercises.json are git-ignored;
// state.json is the legacy runtime state). Exits 1 when any file is invalid.
// data.json in an older format is checked as the backend loads it: migrated first, in memory
// (src/configMigrations.ts, #146), and so is state.json, in the names the legacy import gives it
// (src/stateMigrations.ts: its chores are deeds, its spendings purchases and its transfers gifts). The example must already be in the current format.

// Node 24 strips the modules' types itself (they import nothing)
const { migrateData, DATA_VERSION } = require('./src/configMigrations.ts');
const { migrateSnapshot } = require('./src/stateMigrations.ts');

// Don't validate formats strictly (date-time format is not critical for our test)
const ajv = new Ajv({ allErrors: true, validateFormats: false, discriminator: true });
const read = name => JSON.parse(fs.readFileSync(path.join(__dirname, name), 'utf-8'));
// Registered under their file names, as the backend does (exercises.schema.json $refs data.schema.json)
for (const schema of ['data.schema.json', 'exercises.schema.json', 'state.schema.json']) ajv.addSchema(read(schema), schema);

// [file, schema, required, migrate]
const checks = [
    ['data.example.json', 'data.schema.json', true],
    ['exercises.example.json', 'exercises.schema.json', true],
    ['data.json', 'data.schema.json', false, true],
    ['exercises.json', 'exercises.schema.json', false],
    ['state.json', 'state.schema.json', false, 'state'],
];

console.log('Testing JSON schemas against existing files...\n');
let failed = false;
for (const [file, schema, required, migrate] of checks) {
    console.log(`=== Testing ${file} ===`);
    if (!required && !fs.existsSync(path.join(__dirname, file))) {
        console.log(`- ${file} is not here (skipped)\n`);
        continue;
    }
    try {
        const validate = ajv.getSchema(schema);
        let value = read(file);
        if (migrate === 'state') {
            const migrated = migrateSnapshot(value);
            if (migrated !== value) {
                const old = Object.keys(value).filter(k => !(k in migrated));
                console.log(`- ${file} has the old names ${old.join(', ')}: the import reads them by today's names; checking it so`);
            }
            value = migrated;
        } else if (migrate) {
            const migrated = migrateData(value);
            if (migrated.from !== migrated.to) {
                console.log(`- ${file} is format v${migrated.from}: the backend migrates it to v${migrated.to} when it loads; checking it migrated`);
            }
            value = migrated.value;
        }
        if (validate(value)) {
            console.log(`✓ ${file} is VALID${schema === 'data.schema.json' ? ` (format v${DATA_VERSION})` : ''}\n`);
        } else {
            failed = true;
            console.log(`✗ ${file} is INVALID`);
            console.log('Errors:', JSON.stringify(validate.errors, null, 2));
            console.log();
        }
    } catch (error) {
        failed = true;
        console.log(`✗ Error testing ${file}:`, error.message);
        console.log();
    }
}

console.log('Schema testing complete!');
if (failed) process.exitCode = 1;
