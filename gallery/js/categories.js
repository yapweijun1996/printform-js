// Stable business groups are independent of the generated design manifest.
export const categories = [
  { id: "sales", numbers: [1, 4, 7, 12, 18, 19, 20, 21, 22, 53, 54, 55, 58, 59, 60, 61, 62, 63] },
  { id: "purchasing", numbers: [2, 13, 14, 15, 16, 17, 64, 65] },
  { id: "inventory-logistics", numbers: [3, 5, 23, 24, 25, 26, 27, 28, 29, 41, 66] },
  { id: "finance", numbers: [6, 9, 30, 31, 32, 33, 46, 50, 51, 52, 56, 57, 68] },
  { id: "retail-ecommerce", numbers: [34, 35, 36, 37, 38, 39, 40, 42] },
  { id: "crm", numbers: [43, 44, 45, 47, 48] },
  { id: "hr-administration", numbers: [8, 10, 11, 49] },
  { id: "education", numbers: [67] }
];
export function categoryOf(design) {
  const number = Number(design.no?.replace(/^PF-?/, ""));
  return categories.find((category) => category.numbers.includes(number))?.id;
}
