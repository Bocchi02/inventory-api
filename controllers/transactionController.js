const Transaction = require('../models/Transaction');
const Product = require('../models/Product');

// GET all transactions
exports.getTransactions = async (req, res) => {
  try {
    const { page, limit, type } = req.query; // optional page & limit
    const query = {};
    if (type) query.type = type;

    let transactionsQuery = Transaction.find(query)
      .populate('products.productId', 'name sku')
      .populate('userId', 'username email')
      .sort({ date: -1 });

    // Apply pagination only if page and limit are provided
    let currentPage = 1;
    let perPage = 0;
    if (page && limit) {
      currentPage = parseInt(page);
      perPage = parseInt(limit);
      const skip = (currentPage - 1) * perPage;
      transactionsQuery = transactionsQuery.skip(skip).limit(perPage);
    }

    const transactions = await transactionsQuery;
    const total = await Transaction.countDocuments(query);

    res.status(200).json({
      success: true,
      count: transactions.length,
      total,
      page: currentPage,
      pages: perPage ? Math.ceil(total / perPage) : 1, // if no limit, pages = 1
      data: transactions
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Error fetching transactions',
      error: error.message
    });
  }
};


// GET a single transaction
exports.getTransaction = async (req, res) => {
  try {
    const transaction = await Transaction.findById(req.params.id)
      .populate('products.productId', 'name sku')
      .populate('userId', 'username email');

    if (!transaction) return res.status(404).json({ success: false, message: 'Transaction not found' });

    res.status(200).json({ success: true, data: transaction });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error fetching transaction', error: error.message });
  }
};

exports.createTransaction = async (req, res) => {
  try {
    // Ensure user is present
    const userId = req.user?._id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Unauthorized - user not authenticated' });
    }

    const { products, type, totalAmount: providedTotal, paymentMethod, status, date, notes } = req.body;

    if (!Array.isArray(products) || products.length === 0) {
      return res.status(400).json({ success: false, message: 'Products are required and must be an array' });
    }

    // Validate & normalize products
    const normalizedProducts = products.map((p, idx) => {
      if (!p.productId) throw new Error(`products[${idx}].productId is required`);
      const quantity = Number(p.quantity);
      const price = Number(p.price);
      if (!Number.isFinite(quantity) || quantity <= 0) throw new Error(`products[${idx}].quantity must be a positive number`);
      if (!Number.isFinite(price) || price < 0) throw new Error(`products[${idx}].price must be a number >= 0`);
      return { productId: p.productId, quantity, price };
    });

    // Compute total if not provided
    const computedTotal = normalizedProducts.reduce((sum, p) => sum + p.quantity * p.price, 0);
    const totalAmount = (providedTotal === undefined || providedTotal === null) ? computedTotal : Number(providedTotal);

    // Update stock for each product and validate existence
    for (const p of normalizedProducts) {
      const product = await Product.findById(p.productId);
      if (!product) {
        return res.status(404).json({ success: false, message: `Product ${p.productId} not found` });
      }

      if (type === 'in') {
        product.quantity = (Number(product.quantity) || 0) + p.quantity;
      } else if (type === 'out' || type === 'sale') {
        if ((Number(product.quantity) || 0) < p.quantity) {
          return res.status(400).json({ success: false, message: `Insufficient stock for ${product.name}` });
        }
        product.quantity = (Number(product.quantity) || 0) - p.quantity;
      }

      await product.save();
    }

    const transaction = await Transaction.create({
      products: normalizedProducts,
      type,
      totalAmount,
      paymentMethod,
      status,
      date,
      notes,
      userId
    });

    const populatedTransaction = await Transaction.findById(transaction._id)
      .populate('products.productId', 'name sku')
      .populate('userId', 'username email');

    res.status(201).json({
      success: true,
      message: 'Transaction created successfully',
      data: populatedTransaction
    });
  } catch (error) {
    console.error('createTransaction error:', error);
    res.status(400).json({
      success: false,
      message: 'Error creating transaction',
      error: error.message
    });
  }
};

// DELETE transaction
exports.deleteTransaction = async (req, res) => {
  try {
    const transaction = await Transaction.findById(req.params.id);
    if (!transaction) return res.status(404).json({ success: false, message: 'Transaction not found' });

    // Reverse stock changes
    for (let p of transaction.products) {
      const product = await Product.findById(p.productId);
      if (product) {
        if (transaction.type === 'sale') product.quantity += p.quantity;
        else if (transaction.type === 'in') product.quantity -= p.quantity;
        else if (transaction.type === 'out') product.quantity += p.quantity;
        await product.save();
      }
    }

    await Transaction.findByIdAndDelete(req.params.id);
    res.status(200).json({ success: true, message: 'Transaction deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error deleting transaction', error: error.message });
  }
};
