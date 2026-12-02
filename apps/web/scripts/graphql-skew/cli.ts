import { main } from './run';

// The only entry point of `check:graphql-skew`. It calls `main` unconditionally, so a renamed folder or a
// different way of starting the script can never turn the CI step into a silent pass (exit 0 without running).
process.exit(main(process.argv.slice(2)));
