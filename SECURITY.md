# Security and data protection

This repository is a municipal waste collection driver application prototype. Do not use the production Supabase database for experiments or publish actual driver credentials.

- Use an isolated project for testing; the demo route uses browser-only synthetic data.
- Keep service-role credentials, signing secrets and real collection photographs private.
- Database migrations must be checked for compatibility with existing users, officer/sensor clients and storage policies before production application.
- The hardened candidate is not yet approved as a fully verified production release.
- Report suspected vulnerabilities privately to the repository owner rather than opening a public issue containing credentials, location data, exploit details or personal information.
- Removing obsolete scripts from the current Git tree does not remove their history; rotate any sensitive credentials that may have previously been exposed.
