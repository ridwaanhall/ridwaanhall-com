/**
 * twitter:image is not set by an opengraph-image file, so this segment needs its
 * own; it is the same image, so it re-exports the one implementation. The
 * metadata loader reads the config names from the module's exports, and none of
 * them is a route segment option that must be a literal in the entry file.
 */
export { alt, size, contentType, generateStaticParams, default } from "./opengraph-image";
