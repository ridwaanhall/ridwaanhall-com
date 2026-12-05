// next/navigation is not available offline; the guard only needs a router that records pushes.
window.__pushes = [];
const router = { push: (href) => window.__pushes.push(href), refresh() {}, replace() {}, back() {}, forward() {}, prefetch() {} };
export const useRouter = () => router;
export const usePathname = () => "/";
export const useSearchParams = () => new URLSearchParams();
