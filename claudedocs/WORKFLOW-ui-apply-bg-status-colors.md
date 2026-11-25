# WORKFLOW: Apply Form Background + Status Color System

## Scope
Two UI changes across three files.

---

## Change 1 — Apply Form Background

**File**: `src/app/apply/[slug]/page.tsx`

Replace every instance of the purple gradient with a solid dark-purple background. Also update the submit button to use the brand color.

### Occurrences to update (4 bg + 1 button)

| Line | Current | New |
|------|---------|-----|
| 271 | `bg-gradient-to-br from-purple-600 to-indigo-700` | `bg-[#291960]` |
| 279 | `bg-gradient-to-br from-purple-600 to-indigo-700` | `bg-[#291960]` |
| 293 | `bg-gradient-to-br from-purple-600 to-indigo-700` | `bg-[#291960]` |
| 311 | `bg-gradient-to-br from-purple-600 to-indigo-700` | `bg-[#291960]` |
| 386 | `bg-purple-600 hover:bg-purple-700` | `bg-[#291960] hover:bg-[#1a1040]` |

---

## Change 2 — Canonical Status Color Palette

### Target palette

| Status key | Color name | Tag bg/text | Dot |
|-----------|------------|-------------|-----|
| `application_received` | Gris | `bg-gray-100 / text-gray-600` | `bg-gray-400` |
| `video_requested` | Gris | `bg-gray-100 / text-gray-600` | `bg-gray-400` |
| `video_submitted` | Morado | `bg-purple-100 / text-purple-700` | `bg-purple-500` |
| `hm_interview` | Amarillo | `bg-yellow-100 / text-yellow-700` | `bg-yellow-500` |
| `business_case` | Azul | `bg-blue-100 / text-blue-700` | `bg-blue-500` |
| `chro_interview` | Verde | `bg-emerald-100 / text-emerald-700` | `bg-emerald-500` |
| `hired` | Verde | `bg-green-100 / text-green-800` | `bg-green-500` |
| `rejected` | Rojo | `bg-red-50 / text-red-600` | `bg-red-500` |

> `dot` = the small circle shown next to the status name inside the SelectItem dropdown.

---

## File 2 — `src/app/dashboard/applications/page.tsx`

### Problem
`STATUS_STYLES` lacks an explicit `dot` property. The dropdown dot is computed via string replacement on `bg`:
```tsx
sStyle.bg.replace('bg-', 'bg-').replace('-50', '-500').replace('-100', '-500')
```
Tailwind JIT **purges dynamically constructed class names** — these dot colors may not appear in the production bundle.

### Fix

**Step 1** — Add `dot` to the type and object:

```tsx
const STATUS_STYLES: Record<ApplicationStatus, { bg: string; text: string; label: string; dot: string }> = {
  application_received: { bg: 'bg-gray-100',    text: 'text-gray-600',    label: 'Application Received', dot: 'bg-gray-400'    },
  video_requested:      { bg: 'bg-gray-100',    text: 'text-gray-600',    label: 'Video Requested',      dot: 'bg-gray-400'    },
  video_submitted:      { bg: 'bg-purple-100',  text: 'text-purple-700',  label: 'Video Submitted',      dot: 'bg-purple-500'  },
  hm_interview:         { bg: 'bg-yellow-100',  text: 'text-yellow-700',  label: 'HM Interview',         dot: 'bg-yellow-500'  },
  business_case:        { bg: 'bg-blue-100',    text: 'text-blue-700',    label: 'Business Case',        dot: 'bg-blue-500'    },
  chro_interview:       { bg: 'bg-emerald-100', text: 'text-emerald-700', label: 'CHRO Interview',       dot: 'bg-emerald-500' },
  rejected:             { bg: 'bg-red-50',      text: 'text-red-600',     label: 'Rejected',             dot: 'bg-red-500'     },
  hired:                { bg: 'bg-green-100',   text: 'text-green-800',   label: 'Hired',                dot: 'bg-green-500'   },
}
```

**Step 2** — Replace the string-replace dot with `sStyle.dot` in `SelectItem`:

```tsx
// Before (line ~235):
<span className={`w-2 h-2 rounded-full ${sStyle.bg.replace('bg-', 'bg-').replace('-50', '-500').replace('-100', '-500')}`} />

// After:
<span className={`w-2 h-2 rounded-full ${sStyle.dot}`} />
```

**Step 3** — Update the initials avatar circle (line ~699) to reflect status color.

Currently: always `bg-[#291960]/10 text-[#291960]`

Replace with status-derived colors using a new `avatarBg`/`avatarText` lookup. Add these to STATUS_STYLES:

```tsx
const STATUS_STYLES: Record<ApplicationStatus, { bg: string; text: string; label: string; dot: string; avatarBg: string; avatarText: string }> = {
  application_received: { ..., avatarBg: 'bg-gray-100',    avatarText: 'text-gray-500'    },
  video_requested:      { ..., avatarBg: 'bg-gray-100',    avatarText: 'text-gray-500'    },
  video_submitted:      { ..., avatarBg: 'bg-purple-100',  avatarText: 'text-purple-700'  },
  hm_interview:         { ..., avatarBg: 'bg-yellow-100',  avatarText: 'text-yellow-700'  },
  business_case:        { ..., avatarBg: 'bg-blue-100',    avatarText: 'text-blue-700'    },
  chro_interview:       { ..., avatarBg: 'bg-emerald-100', avatarText: 'text-emerald-700' },
  rejected:             { ..., avatarBg: 'bg-red-50',      avatarText: 'text-red-500'     },
  hired:                { ..., avatarBg: 'bg-green-100',   avatarText: 'text-green-800'   },
}
```

Then in the table row, derive from `STATUS_STYLES[app.application_status]`:

```tsx
// Before:
<div className="w-9 h-9 rounded-full bg-[#291960]/10 flex items-center justify-center text-[#291960] font-semibold text-xs flex-shrink-0">

// After:
const appStyle = STATUS_STYLES[app.application_status] || STATUS_STYLES.application_received
...
<div className={`w-9 h-9 rounded-full flex items-center justify-center font-semibold text-xs flex-shrink-0 ${appStyle.avatarBg} ${appStyle.avatarText}`}>
```

---

## File 3 — `src/app/dashboard/applications/[id]/page.tsx`

### Problem
This file has a divergent `STATUS_STYLES` — three statuses use incorrect colors:

| Status | Current (wrong) | Correct |
|--------|----------------|---------|
| `video_requested` | `bg-indigo-50 / text-indigo-700` | `bg-gray-100 / text-gray-600` |
| `hm_interview` | `bg-sky-50 / text-sky-700` | `bg-yellow-100 / text-yellow-700` |
| `business_case` | `bg-amber-50 / text-amber-700` | `bg-blue-100 / text-blue-700` |

### Fix — sync to canonical palette (lines 56–65):

```tsx
const STATUS_STYLES: Record<ApplicationStatus, { bg: string; text: string; label: string }> = {
  application_received: { bg: 'bg-gray-100',    text: 'text-gray-600',    label: 'Application Received' },
  video_requested:      { bg: 'bg-gray-100',    text: 'text-gray-600',    label: 'Video Requested'      },
  video_submitted:      { bg: 'bg-purple-100',  text: 'text-purple-700',  label: 'Video Submitted'      },
  hm_interview:         { bg: 'bg-yellow-100',  text: 'text-yellow-700',  label: 'HM Interview'         },
  business_case:        { bg: 'bg-blue-100',    text: 'text-blue-700',    label: 'Business Case'        },
  chro_interview:       { bg: 'bg-emerald-100', text: 'text-emerald-700', label: 'CHRO Interview'       },
  rejected:             { bg: 'bg-red-50',      text: 'text-red-600',     label: 'Rejected'             },
  hired:                { bg: 'bg-green-100',   text: 'text-green-800',   label: 'Hired'                },
}
```

---

## Implementation Order

1. `apply/[slug]/page.tsx` — background (5 replacements, no logic change)
2. `applications/[id]/page.tsx` — sync STATUS_STYLES (3 lines updated)
3. `applications/page.tsx` — add `dot`+`avatarBg`+`avatarText` to STATUS_STYLES, update SelectItem dot, update avatar circle

## Verification Checklist

- [ ] Apply form: solid dark-purple background on all 4 states (loading, error, submitted, main)
- [ ] Apply form submit button: `#291960` with `#1a1040` hover
- [ ] Applications list: SelectItem dots render in the correct color for all 8 statuses
- [ ] Applications list: SelectTrigger pill bg/text match the palette
- [ ] Applications list: Avatar circle reflects current status color
- [ ] Application detail: Status badge uses correct colors for all 8 statuses
