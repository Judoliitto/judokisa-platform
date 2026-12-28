// Pulumi compiles a TypeScript entry point with its own old setup, which refuses our ".ts" imports.
// From a JavaScript entry point, Node runs the TypeScript files directly.
import "./index.ts";
