const PALETTE = [
  { light: '#dbeafe', dark: '#1e40af', accent: '#3b82f6' },
  { light: '#dcfce7', dark: '#166534', accent: '#16a34a' },
  { light: '#f3e8ff', dark: '#6b21a8', accent: '#9333ea' },
  { light: '#ffedd5', dark: '#9a3412', accent: '#ea580c' },
  { light: '#fce7f3', dark: '#9d174d', accent: '#db2777' },
  { light: '#ccfbf1', dark: '#134e4a', accent: '#0d9488' },
  { light: '#fee2e2', dark: '#991b1b', accent: '#dc2626' },
  { light: '#fef9c3', dark: '#713f12', accent: '#ca8a04' },
  { light: '#e0e7ff', dark: '#3730a3', accent: '#4f46e5' },
  { light: '#f0fdf4', dark: '#14532d', accent: '#15803d' },
];

export function getCategoryColor(category: string) {
  let hash = 5381;
  for (let i = 0; i < category.length; i++) {
    hash = ((hash << 5) + hash + category.charCodeAt(i)) | 0;
  }
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

export function formatCategoryName(raw: string): string {
  return raw
    .replace(/[-_]/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatDate(date: Date): string {
  return date.toLocaleDateString('es-ES', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}
