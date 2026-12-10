const chocolateImage = "https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&fm=webp&w=600&q=75";
const celebrationImage = "https://images.unsplash.com/photo-1571115177098-24ec42ed204d?auto=format&fit=crop&fm=webp&w=600&q=75";
const berryImage = "https://images.unsplash.com/photo-1565958011703-44f9829ba187?auto=format&fit=crop&fm=webp&w=600&q=75";

export const seedProducts = [
  ["Hazelnut Truffle", "Chocolate", 750, 1500, chocolateImage, true],
  ["Ferrero Rocher Truffle", "Chocolate", 900, 1800, chocolateImage, true],
  ["Nutella Truffle", "Chocolate", 800, 1600, chocolateImage, false],
  ["Chocolate Truffle", "Chocolate", 600, 1200, chocolateImage, true],
  ["Chocolate", "Chocolate", 500, 1000, chocolateImage, false],
  ["Oreo Chocolate", "Chocolate", 550, 1000, chocolateImage, false],
  ["Black Forest", "Classic", 500, 1000, celebrationImage, true],
  ["White Forest", "Classic", 500, 1000, celebrationImage, false],
  ["Rasmalai", "Indian favourites", 650, 1300, celebrationImage, false],
  ["Biscoff", "Chocolate", 700, 1400, chocolateImage, true],
  ["Truffle Biscoff", "Chocolate", 800, 1600, chocolateImage, false],
  ["Chocolate Vanilla", "Chocolate", 600, 1000, chocolateImage, false],
  ["Chocolate Biscoff", "Chocolate", 650, 1300, chocolateImage, false],
  ["Black Currant", "Fruit", 450, 900, berryImage, false],
  ["Blueberry", "Fruit", 450, 900, berryImage, false],
  ["Strawberry", "Fruit", 350, 700, berryImage, true],
  ["Butterscotch", "Classic", 350, 700, celebrationImage, false],
  ["Pineapple", "Fruit", 350, 700, berryImage, false],
  ["Vanilla", "Classic", 350, 700, celebrationImage, false],
  ["Mango", "Fruit", 450, 900, berryImage, false],
  ["Red Velvet", "Classic", 500, 1000, celebrationImage, true],
  ["Truffle Dry Nuts", "Chocolate", 700, 1400, chocolateImage, false],
  ["Mixed Fruit", "Fruit", 550, 1100, berryImage, false],
  ["Dry Vanilla Nuts Tea Cake", "Dry cakes", null, null, celebrationImage, false],
  ["Dry Chocolate Tea Cake", "Dry cakes", null, null, chocolateImage, false]
].map(([name, category, halfPrice, kiloPrice, imageUrl, featured], index) => ({
  id: `cake-${index + 1}`,
  name,
  category,
  halfPrice,
  kiloPrice,
  imageUrl,
  featured
}));
