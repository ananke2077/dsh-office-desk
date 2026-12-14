// Run every test file in one process. `node --test` would spawn a child per
// file, which the DSH file sandbox blocks (EPERM on spawn); node:test itself
// runs the imported suites in-process.
import './kinds.test.mjs'
import './paths.test.mjs'
import './range.test.mjs'
import './http.test.mjs'
import './routes.test.mjs'
import './dictionary.test.mjs'
import './extras.test.mjs'
import './render.test.mjs'
import './search.test.mjs'
import './client-smoke.test.mjs'
