
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
require('dotenv').config();

const User = require('./models/User');

async function createOrUpdateAdmin() {
	await mongoose.connect(process.env.MONGO_URI);
	const adminEmail = 'admin@navostra.com';
	const adminPassword = 'admin123@F';
	let user = await User.findOne({ email: adminEmail });
	if (!user) {
		const hashed = await bcrypt.hash(adminPassword, 10);
		await User.create({ email: adminEmail, password: hashed, role: 'admin' });
		console.log('Admin user created');
	} else {
		user.role = 'admin';
		user.password = await bcrypt.hash(adminPassword, 10);
		await user.save();
		console.log('Admin user updated');
	}
	mongoose.disconnect();
}

createOrUpdateAdmin();
