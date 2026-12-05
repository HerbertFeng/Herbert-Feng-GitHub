// Ornament color themes. Each ornament slot cycles through `ornaments`.
export const THEMES = {
  classic: {
    name: 'Classic Red & Gold',
    ornaments: [
      { color: '#c00a24', metal: 0.3, rough: 0.22 },
      { color: '#f0b630', metal: 1.0, rough: 0.22 },
      { color: '#e2e6ee', metal: 1.0, rough: 0.12 },
      { color: '#0e8a4c', metal: 0.3, rough: 0.22 },
    ],
    tinsel: '#e8b941',
    ribbon: { color: '#9c0f22', striped: false },
  },
  frost: {
    name: 'Winter Frost',
    ornaments: [
      { color: '#8fc8f2', metal: 0.45, rough: 0.42 },
      { color: '#e8eef6', metal: 1.0, rough: 0.08 },
      { color: '#2a63c4', metal: 0.35, rough: 0.2 },
      { color: '#f4f8fd', metal: 0.1, rough: 0.55 },
    ],
    tinsel: '#e3ecf6',
    ribbon: { color: '#bcd8f2', striped: false },
  },
  candy: {
    name: 'Candy Cane',
    ornaments: [
      { color: '#d6102e', metal: 0.25, rough: 0.18 },
      { color: '#fbf6ef', metal: 0.05, rough: 0.22 },
      { color: '#ffffff', metal: 0.05, rough: 0.2, striped: true },
      { color: '#d6102e', metal: 0.25, rough: 0.18 },
      { color: '#ffffff', metal: 0.05, rough: 0.2, striped: true },
      { color: '#2b9c62', metal: 0.25, rough: 0.2 },
    ],
    tinsel: '#ee2b45',
    ribbon: { color: '#ffffff', striped: true },
  },
};

export const THEME_ORDER = ['classic', 'frost', 'candy'];
