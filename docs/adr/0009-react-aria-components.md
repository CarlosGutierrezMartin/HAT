---
status: accepted
date: 2026-09-23
---

# Use React Aria Components for accessible UI

## Context and Problem Statement

The dashboard targets WCAG 2.2 AA. The kanban board must allow moving cards without dragging (success criterion 2.5.7 Dragging Movements) and with the keyboard.

## Considered Options

* React Aria Components
* A styled component kit
* Hand-built components

## Decision Outcome

Chosen option: "React Aria Components", because it provides accessible, unstyled primitives including keyboard-accessible drag and drop, so we can meet AA with our own Tailwind-based design tokens.

### Consequences

* Good, because accessibility behaviour is maintained upstream and well tested.
* Bad, because every component needs our own styling.

## More Information

* W3C, *WCAG 2.2*: https://www.w3.org/TR/WCAG22/
