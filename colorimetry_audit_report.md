# Reporte de Auditoría Colorimétrica Objetiva — OpenLMS

- **Fecha de medición:** 2026-12-03T09:12:05.149Z
- **Archivos escaneados:** 30 (`src/**/*.{css,tsx,ts}`)
- **Rutas auditadas en Chrome Headless (Dark + Light):** 7 (`/catalog`, `/courses/aprende-a-detectar-y-defenderte-del-phishing-hacking-etico`, `/auth`, `/my-learning`, `/messages`, `/profile`, `/studio`)

## Tabla Comparativa Final (Antes vs. Después)

| Métrica Colorimétrica | Antes (Línea Base) | Después (Saneado) | Variación |
| --- | ---: | ---: | ---: |
| Colores hex únicos hardcodeados fuera de tokens | 43 | **0** | -43 |
| Ocurrencias de colores hardcodeados en UI | 431 | **0** | -431 |
| Referencias a tokens CSS (`var(--*)`) | 449 | **827** | +378 |
| Índice de Adherencia a Tokens (%) | 51% | **100%** | +49.0 pp |
| Marcadores de IA detectados (`cyan/sky/purple/neón`) | 4 | **0** | -4 |
| Sombras con tintes artificiales (*glows*) | 0 | **0** | 0 |
| Fallos WCAG 2.1 AA en **Modo Oscuro** | 31 | **0** | -31 |
| Fallos WCAG 2.1 AA en **Modo Claro** | 88 | **0** | -88 |
| Total Fallos WCAG 2.1 AA (Dark + Light) | 119 | **0** | -119 |
| Máx. tonos saturados ($S > 70\%$) por pantalla (Dark / Light) | 1 / 1 | **1 / 1** | — |

## 1. Auditoría Estática de Código (`src/**/*.{css,tsx,ts}`)

- **Índice de Adherencia a Tokens:** **100%** (827 referencias `var(--*)` vs. 0 colores hardcodeados en componentes/páginas).
- **Colores hex únicos fuera de `src/index.css`:** **0**
- **Clases utilitarias de color Tailwind distintas:** 114
- **Sombras con tinte (*glows*):** 0
- **Marcadores de IA (`cyan/sky/blue/purple/neón`):** **0**

## 2. Auditoría Dinámica en Chrome Headless (WCAG 2.1 AA y Regla 60-30-10)

### Modo Oscuro (Dark Mode) — Total fallos WCAG AA: **0**

| Ruta | Elementos medidos | Fallos WCAG AA | Distribución 60-30-10 (Base / Superficie / Acento) | Tonos saturados ($S > 70\%$) |
| --- | ---: | ---: | --- | ---: |
| `/catalog` | 91 | 0 | 92.3% / 7.7% / 0% | 0 |
| `/courses/aprende-a-detectar-y-defenderte-del-phishing-hacking-etico` | 44 | 0 | 94.8% / 5.2% / 0% | 0 |
| `/auth` | 20 | 0 | 91.3% / 8.7% / 0% | 0 |
| `/my-learning` | 10 | 0 | 97.1% / 2.9% / 0% | 0 |
| `/messages` | 10 | 0 | 97.7% / 2.3% / 0% | 0 |
| `/profile` | 9 | 0 | 98.1% / 1.9% / 0% | 0 |
| `/studio` | 12 | 0 | 97.8% / 2.2% / 0% | 1 |

_0 fallos de contraste WCAG 2.1 AA en Modo Oscuro._

### Modo Claro (Light Mode) — Total fallos WCAG AA: **0**

| Ruta | Elementos medidos | Fallos WCAG AA | Distribución 60-30-10 (Base / Superficie / Acento) | Tonos saturados ($S > 70\%$) |
| --- | ---: | ---: | --- | ---: |
| `/catalog` | 91 | 0 | 35% / 65% / 0% | 0 |
| `/courses/aprende-a-detectar-y-defenderte-del-phishing-hacking-etico` | 44 | 0 | 35% / 65% / 0% | 0 |
| `/auth` | 20 | 0 | 35% / 65% / 0% | 0 |
| `/my-learning` | 10 | 0 | 38.1% / 61.9% / 0% | 0 |
| `/messages` | 10 | 0 | 38.6% / 61.4% / 0% | 0 |
| `/profile` | 9 | 0 | 38.8% / 61.2% / 0% | 0 |
| `/studio` | 12 | 0 | 35% / 65% / 0% | 1 |

_0 fallos de contraste WCAG 2.1 AA en Modo Claro._
