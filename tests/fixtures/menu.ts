// Test-only data. Never import this module from application or operator code.
import { emptyMenu, type Menu } from "../../shared/menu.js";

export function createTestMenu(): Menu {
  const menu = emptyMenu(
    "test-venue",
    "Test Venue",
    "NPR",
    "https://menu.example.com",
  );
  menu.items = [
    {
      id: "item",
      category: "food",
      name: "Test Item",
      description: "",
      price: 250,
      image: "",
      available: true,
      label: "Vegan",
    },
    {
      id: "latte",
      category: "drinks",
      name: "Café Latte",
      description: "",
      price: 150,
      image: "",
      available: true,
      label: "Popular",
    },
    {
      id: "vegan",
      category: "food",
      name: "Vegan Item",
      description: "",
      price: 200,
      image: "",
      available: true,
      label: "Vegan",
    },
    {
      id: "unavailable",
      category: "food",
      name: "Unavailable Item",
      description: "",
      price: 100,
      image: "",
      available: false,
      label: "",
    },
  ];
  return menu;
}
