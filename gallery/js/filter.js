import { categoryOf } from "./categories.js";

export function filterDesigns(designs, { category = "all", type = "all", paper = "all", query = "" } = {}) {
  const needle = query.trim().toLocaleLowerCase();
  return designs.filter((design) => {
    if (category !== "all" && categoryOf(design) !== category) return false;
    if (type !== "all" && design.type !== type) return false;
    if (paper !== "all" && design.paper !== paper) return false;
    if (!needle) return true;
    // Titles and styles of every language are searchable, so a design can be found in any of them.
    const searchable = [design.no, design.id, ...Object.values(design.title), ...Object.values(design.style ?? {}), design.type, design.paper, ...design.tags].join(" ").toLocaleLowerCase();
    return searchable.includes(needle);
  });
}

export function uniqueValues(designs, key) {
  return [...new Set(designs.map((design) => design[key]))].sort();
}
