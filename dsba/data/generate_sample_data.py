"""Generate a synthetic foodhub_sample.csv for running FoodHub.ipynb without course data.

Usage:
    python scripts/generate_sample_data.py [--output foodhub_sample.csv] [--rows 1600] [--seed 2026] [--force]

All restaurant names, customer IDs, order IDs, and measurements are synthetic.
They match the 9-column schema expected by FoodHub.ipynb so every cell executes
end-to-end, while producing different figures from the original 2022 course dataset.
"""
import argparse
import csv
import random
from pathlib import Path

FIELDNAMES = [
    'order_id',
    'customer_id',
    'restaurant_name',
    'cuisine_type',
    'cost_of_the_order',
    'day_of_the_week',
    'rating',
    'food_preparation_time',
    'delivery_time',
]

CUISINES = [
    ('American', 0.28),
    ('Japanese', 0.22),
    ('Italian', 0.16),
    ('Chinese', 0.11),
    ('Mexican', 0.06),
    ('Indian', 0.05),
    ('Mediterranean', 0.04),
    ('Thai', 0.03),
    ('French', 0.03),
    ('Korean', 0.02),
]

# Synthetic restaurant catalog: (name, cuisine, weight).
# First 10 are high-volume so top-10 EDA charts and rating-count > 50 filters are populated.
RESTAURANTS = [
    ('Harbor Burger Co.', 'American', 12.0),
    ('Cedar Sushi Kitchen', 'Japanese', 10.5),
    ('Trattoria Verde', 'Italian', 9.5),
    ('Lantern Dumpling House', 'Chinese', 8.5),
    ('Maple Diner', 'American', 7.5),
    ('Koto Ramen Bar', 'Japanese', 6.5),
    ('Olive & Fig', 'Mediterranean', 6.0),
    ('Saffron Courtyard', 'Indian', 5.5),
    ('Café Lumière', 'French', 5.0),
    ('Sol Mesa Taqueria', 'Mexican', 4.8),
    ('Northside Smokehouse', 'American', 2.4),
    ('Bayside Izakaya', 'Japanese', 2.2),
    ('Via Roma Pasta', 'Italian', 2.2),
    ('Jade Wok Express', 'Chinese', 2.0),
    ('Chili Lime Cantina', 'Mexican', 1.8),
    ('Lotus Curry Room', 'Thai', 1.8),
    ('Seoul Grill House', 'Korean', 1.7),
    ('Canal Street Deli', 'American', 1.6),
    ('Bento & Broth', 'Japanese', 1.5),
    ('Piazza Oven', 'Italian', 1.5),
    ('Golden Bamboo', 'Chinese', 1.4),
    ('Cardamom Spice', 'Indian', 1.3),
    ('Aegean Table', 'Mediterranean', 1.2),
    ('Lemongrass Noodle', 'Thai', 1.2),
    ('Bistro Marais', 'French', 1.1),
    ('Hanok Kitchen', 'Korean', 1.1),
    ('Parkview Sandwiches', 'American', 1.0),
    ('Sakura Roll', 'Japanese', 1.0),
    ('Bellini Trattoria', 'Italian', 0.9),
    ('Silk Road Noodles', 'Chinese', 0.9),
]


def build_rows(n_rows, seed):
    rng = random.Random(seed)
    rest_names = [r[0] for r in RESTAURANTS]
    rest_cuisines = {r[0]: r[1] for r in RESTAURANTS}
    rest_weights = [r[2] for r in RESTAURANTS]

    # Power-law-like customer pool so top customers repeat orders.
    frequent_customers = [50001 + i for i in range(15)]
    regular_customers = [50100 + i for i in range(850)]

    rows = []
    # Guarantee every cuisine and top-10 restaurant has both Weekday and Weekend entries.
    seed_pairs = []
    for r_name, r_cuisine, _ in RESTAURANTS[:10]:
        seed_pairs.append((r_name, r_cuisine, 'Weekday'))
        seed_pairs.append((r_name, r_cuisine, 'Weekend'))
    seen_cuisines = {c for _, c, _ in seed_pairs}
    for c_name, _ in CUISINES:
        if c_name not in seen_cuisines:
            match = next(r[0] for r in RESTAURANTS if r[1] == c_name)
            seed_pairs.append((match, c_name, 'Weekday'))
            seed_pairs.append((match, c_name, 'Weekend'))

    for idx in range(n_rows):
        order_id = 200001 + idx
        if rng.random() < 0.08:
            customer_id = rng.choice(frequent_customers)
        else:
            customer_id = rng.choice(regular_customers)

        if idx < len(seed_pairs):
            restaurant, cuisine, day_type = seed_pairs[idx]
        else:
            restaurant = rng.choices(rest_names, weights=rest_weights, k=1)[0]
            cuisine = rest_cuisines[restaurant]
            day_type = 'Weekend' if rng.random() < 0.68 else 'Weekday'

        cost = round(max(4.50, min(35.99, rng.gammavariate(5.0, 3.2))), 2)

        r_roll = rng.random()
        if r_roll < 0.36:
            rating = 'Not given'
        elif r_roll < 0.68:
            rating = '5'
        elif r_roll < 0.89:
            rating = '4'
        else:
            rating = '3'

        prep_time = rng.randint(20, 35)
        if day_type == 'Weekday':
            delivery_time = rng.randint(22, 34)
        else:
            delivery_time = rng.randint(15, 31)

        rows.append({
            'order_id': order_id,
            'customer_id': customer_id,
            'restaurant_name': restaurant,
            'cuisine_type': cuisine,
            'cost_of_the_order': f'{cost:.2f}',
            'day_of_the_week': day_type,
            'rating': rating,
            'food_preparation_time': prep_time,
            'delivery_time': delivery_time,
        })
    return rows


def generate_csv(output='foodhub_sample.csv', rows=1600, seed=2026, force=False):
    out_path = Path(output)
    if out_path.exists() and not force:
        raise FileExistsError(
            f'Refusing to overwrite existing {out_path}. Pass force=True / --force to replace it.'
        )

    data = build_rows(rows, seed)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open('w', encoding='utf-8', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=FIELDNAMES, lineterminator='\n')
        writer.writeheader()
        writer.writerows(data)
    return out_path, len(data)


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('--output', default='foodhub_sample.csv',
                    help='Output CSV path (default: foodhub_sample.csv)')
    ap.add_argument('--rows', type=int, default=1600,
                    help='Number of synthetic orders to generate (default: 1600)')
    ap.add_argument('--seed', type=int, default=2026,
                    help='Random seed for reproducible synthetic data (default: 2026)')
    ap.add_argument('--force', action='store_true',
                    help='Overwrite output file if it already exists')
    args = ap.parse_args()

    try:
        out_path, count = generate_csv(args.output, args.rows, args.seed, args.force)
    except FileExistsError as exc:
        raise SystemExit(str(exc))

    print(f'Wrote {count} synthetic rows to {out_path} (seed={args.seed})')


if __name__ == '__main__':
    main()
