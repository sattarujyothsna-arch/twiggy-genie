export const HERO_IMAGE = '/src/assets/images/hero_indian_feast_1798267823053.jpg';

const CUISINE_IMAGE_MAP: Record<string, string> = {
  'South Indian': '/src/assets/images/cuisine_south_indian_1798267822896.jpg',
  Biryani: '/src/assets/images/cuisine_biryani_1798267822536.jpg',
  'North Indian': '/src/assets/images/cuisine_north_indian_1798267821484.jpg',
  Chinese: '/src/assets/images/cuisine_chinese_street_1798267824390.jpg',
  'Street Food': '/src/assets/images/cuisine_chinese_street_1798267824390.jpg',
  Desserts: '/src/assets/images/cuisine_desserts_healthy_1798267824350.jpg',
  Healthy: '/src/assets/images/cuisine_south_indian_1798267822896.jpg',
  Seafood: '/src/assets/images/cuisine_biryani_1798267822536.jpg',
};

export function getCuisineImage(cuisine: string): string {
  return CUISINE_IMAGE_MAP[cuisine] || HERO_IMAGE;
}

export const FEATURED_CUISINES = [
  {
    name: 'South Indian',
    subtitle: 'Crisp dosas & chutneys',
    image: '/src/assets/images/cuisine_south_indian_1798267822896.jpg',
  },
  {
    name: 'Biryani',
    subtitle: 'Slow-cooked saffron rice',
    image: '/src/assets/images/cuisine_biryani_1798267822536.jpg',
  },
  {
    name: 'North Indian',
    subtitle: 'Velvet curries & naan',
    image: '/src/assets/images/cuisine_north_indian_1798267821484.jpg',
  },
  {
    name: 'Chinese',
    subtitle: 'Wok-tossed bowls',
    image: '/src/assets/images/cuisine_chinese_street_1798267824390.jpg',
  },
  {
    name: 'Desserts',
    subtitle: 'Warm sweets & saffron',
    image: '/src/assets/images/cuisine_desserts_healthy_1798267824350.jpg',
  },
];
