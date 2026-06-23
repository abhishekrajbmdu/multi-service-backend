/**
 * Seed script — populates the database with realistic demo data.
 * Run: node scripts/seed.js
 * Add --fresh flag to wipe non-admin users + orders before seeding.
 */

require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const mongoose = require('mongoose');
const crypto = require('crypto');

const FRESH = process.argv.includes('--fresh');

const indianNames = [
  'Rajesh Kumar', 'Priya Sharma', 'Amit Patel', 'Sunita Devi', 'Vikram Singh',
  'Pooja Yadav', 'Suresh Gupta', 'Kavita Mishra', 'Arun Tiwari', 'Meena Joshi',
  'Ravi Verma', 'Anita Chauhan', 'Mohan Rao', 'Shanti Nair', 'Deepak Mehta',
  'Rekha Iyer', 'Santosh Dubey', 'Lakshmi Reddy', 'Pankaj Thakur', 'Geeta Pandey',
];

const vehicles = ['Auto Rickshaw', 'Motorcycle', 'Mini Truck', 'Cycle', 'E-Scooter'];
const cities   = ['Lucknow', 'Varanasi', 'Gorakhpur', 'Allahabad', 'Kanpur'];
const orderTypes = ['grocery', 'medicine', 'vegetables', 'rides', 'dairy'];
const orderStatuses = ['pending', 'accepted', 'in_progress', 'delivered', 'cancelled'];
const itemNames = {
  grocery: ['Rice 5kg', 'Wheat Flour 10kg', 'Sugar 2kg', 'Dal 1kg', 'Oil 1L'],
  medicine: ['Paracetamol 500mg', 'Crocin', 'Vitamin C', 'Azithromycin', 'Omeprazole'],
  vegetables: ['Tomato 1kg', 'Onion 2kg', 'Potato 3kg', 'Spinach 500g', 'Carrot 1kg'],
  rides: ['Auto Ride', 'Bike Ride', 'Mini Car Ride'],
  dairy: ['Milk 1L', 'Paneer 500g', 'Butter 100g', 'Curd 500g', 'Ghee 500ml'],
};

function randEl(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function randInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }
function randPhone() { return `${randEl(['6','7','8','9'])}${String(randInt(100000000, 999999999))}`; }
function daysAgo(n) { return new Date(Date.now() - n * 24 * 60 * 60 * 1000); }

(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('Connected to MongoDB');

  const User  = require('../src/modules/auth/auth.model');
  const Order = require('../src/modules/orders/order.model');

  if (FRESH) {
    await User.deleteMany({ role: { $ne: 'admin' } });
    await Order.deleteMany({});
    console.log('Wiped non-admin users and orders');
  }

  // ── Customers (8) ─────────────────────────────────────────────────────────
  const customerData = indianNames.slice(0, 8).map((name, i) => ({
    name,
    phone: randPhone(),
    email: `customer${i + 1}@demo.com`,
    role: 'customer',
    isProfileComplete: true,
    createdAt: daysAgo(randInt(1, 60)),
  }));
  const customers = await User.insertMany(customerData);
  console.log(`✅ ${customers.length} customers created`);

  // ── Drivers (6) ───────────────────────────────────────────────────────────
  const driverData = indianNames.slice(8, 14).map((name, i) => ({
    name,
    phone: randPhone(),
    email: `driver${i + 1}@demo.com`,
    role: 'driver',
    isProfileComplete: true,
    vehicleType: randEl(vehicles),
    city: randEl(cities),
    isOnline: Math.random() > 0.4,
    createdAt: daysAgo(randInt(5, 90)),
  }));
  const drivers = await User.insertMany(driverData);
  console.log(`✅ ${drivers.length} drivers created`);

  // ── Vendors (3) ───────────────────────────────────────────────────────────
  const vendorData = indianNames.slice(14, 17).map((name, i) => ({
    name,
    phone: randPhone(),
    email: `vendor${i + 1}@demo.com`,
    role: 'vendor',
    isProfileComplete: true,
    city: randEl(cities),
    createdAt: daysAgo(randInt(10, 120)),
  }));
  const vendors = await User.insertMany(vendorData);
  console.log(`✅ ${vendors.length} vendors created`);

  // ── Orders (25) ───────────────────────────────────────────────────────────
  const orderDocs = Array.from({ length: 25 }, (_, i) => {
    const type    = randEl(orderTypes);
    const status  = randEl(orderStatuses);
    const names   = itemNames[type];
    const items   = Array.from({ length: randInt(1, 3) }, () => {
      const item = randEl(names);
      const qty  = randInt(1, 3);
      const price = randInt(20, 300);
      return { name: item, quantity: qty, price, total: qty * price };
    });
    const subtotal = items.reduce((s, it) => s + it.total, 0);
    const driver   = status !== 'pending' ? randEl(drivers) : null;

    return {
      customerId:  randEl(customers)._id,
      driverId:    driver?._id || null,
      orderType:   type,
      status,
      items,
      subtotal,
      deliveryFee: randInt(10, 50),
      total:       subtotal + randInt(10, 50),
      address:     `${randInt(1, 200)}, ${randEl(['MG Road', 'Civil Lines', 'Hazratganj', 'Gomti Nagar'])}, ${randEl(cities)}`,
      createdAt:   daysAgo(randInt(0, 30)),
    };
  });

  await Order.insertMany(orderDocs);
  console.log(`✅ 25 orders created`);

  console.log('\n🎉 Seeding complete!');
  await mongoose.disconnect();
})().catch((err) => {
  console.error('Seed error:', err.message);
  process.exit(1);
});
