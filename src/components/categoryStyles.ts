import type { CategoryKey } from '../data/dashboard'
import type { Priority } from '../data/tasks'

// How each category and priority looks, in one place. Full class names are written out so Tailwind can see them.
export const CATEGORY_STYLE: Record<CategoryKey, { stripe: string; fill: string; text: string; card: string; chip: string }> = {
  dev: { stripe: 'border-l-blue', fill: 'bg-blue', text: 'text-blue-dark', card: 'bg-blue-card', chip: 'bg-blue-pastel text-blue-dark' },
  clean: { stripe: 'border-l-green', fill: 'bg-green', text: 'text-green-dark', card: 'bg-green-card', chip: 'bg-green-pastel text-green-dark' },
  mgmt: { stripe: 'border-l-lavender', fill: 'bg-lavender', text: 'text-lavender-dark', card: 'bg-lavender-card', chip: 'bg-lavender-pastel text-lavender-dark' },
  bi: { stripe: 'border-l-amber', fill: 'bg-amber', text: 'text-amber-dark', card: 'bg-amber-card', chip: 'bg-amber-pastel text-amber-dark' },
}

export const PRIORITY_STYLE: Record<Priority, { label: string; colour: string }> = {
  high: { label: 'High priority', colour: 'bg-red-pastel text-red-dark' },
  medium: { label: 'Medium priority', colour: 'bg-[#EEF2FB] text-[#3A455C]' },
  low: { label: 'Low priority', colour: 'bg-[#F2F5F9] text-muted' },
}
