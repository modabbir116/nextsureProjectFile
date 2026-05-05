const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const nodemailer = require("nodemailer");
require("dotenv").config();

const app = express();
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || "nextsure_local_secret_change_me";
const CLIENT_URL = process.env.CLIENT_URL || `http://localhost:${PORT}`;

app.use(cors({ origin: "*", methods: ["GET", "POST", "PUT", "DELETE"], credentials: true }));
app.use(express.json({ limit: "15mb" }));
app.use(express.urlencoded({ extended: true, limit: "15mb" }));
app.use(express.static(path.join(__dirname, "public")));
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

const uploadDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => cb(null, Date.now() + "-" + file.originalname.replace(/\s+/g, "_")),
});
const upload = multer({ storage });

function hashPassword(password){ return crypto.createHash("sha256").update(String(password || "") + JWT_SECRET).digest("hex"); }
function verifyPassword(password, passwordHash){ return hashPassword(password) === passwordHash; }
function b64(obj){ return Buffer.from(JSON.stringify(obj)).toString("base64url"); }
function signToken(payload){
  const data = b64({ ...payload, iat: Date.now(), exp: Date.now() + 1000*60*60*24*7 });
  const sig = crypto.createHmac("sha256", JWT_SECRET).update(data).digest("base64url");
  return `${data}.${sig}`;
}
function verifyToken(token){
  if(!token || !token.includes(".")) return null;
  const [data, sig] = token.split(".");
  const expected = crypto.createHmac("sha256", JWT_SECRET).update(data).digest("base64url");
  if(sig !== expected) return null;
  const payload = JSON.parse(Buffer.from(data, "base64url").toString());
  if(payload.exp && Date.now() > payload.exp) return null;
  return payload;
}
function publicUser(user){
  if(!user) return null;
  return { id:String(user._id), name:user.name, email:user.email, phone:user.phone, role:user.role, address:user.address, branchName:user.branchName, agencyName:user.agencyName, photoURL:user.photoURL, status:user.status };
}
async function auth(req,res,next){
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const payload = verifyToken(token);
  if(!payload) return res.status(401).json({ success:false, message:"Unauthorized. Please login first." });
  const user = await User.findById(payload.id);
  if(!user || user.status === "disabled") return res.status(401).json({ success:false, message:"Account disabled or not found." });
  req.user = user; next();
}
function canSeeOrder(user, order){
  if(user.role === "main-admin") return true;
  if(user.role === "branch-admin") return String(order.assignedBranchId || "") === String(user._id) || String(order.assignedBranchEmail || "").toLowerCase() === user.email;
  if(user.role === "agency") return String(order.createdById || "") === String(user._id) || String(order.createdByEmail || "").toLowerCase() === user.email;
  if(user.role === "customer") return String(order.createdById || "") === String(user._id) || String(order.createdByEmail || "").toLowerCase() === user.email;
  return false;
}
function requireRole(...roles){ return (req,res,next)=> roles.includes(req.user.role) ? next() : res.status(403).json({success:false,message:"Permission denied"}); }

const userSchema = new mongoose.Schema({
  name:String, email:{type:String, unique:true, lowercase:true, trim:true}, phone:String, address:String,
  role:{ type:String, enum:["main-admin","branch-admin","agency","customer"], default:"customer" },
  branchName:String, agencyName:String, photoURL:String, provider:{type:String, default:"email"},
  passwordHash:String, resetCode:String, resetExpires:Date, status:{type:String, default:"active"}
}, { timestamps:true });
const User = mongoose.model("User", userSchema);

const orderSchema = new mongoose.Schema({
  orderId:{type:String, unique:true, index:true}, customerName:String, contact:String, email:String, dob:String, age:String,
  country:String, occupation:String, travelDate:String, address:String, company:String, plan:String, duration:String,
  multiplier:Number, offer:Number, total:Number, status:{type:String, default:"Pending"}, passportFile:String,
  policyPdf:String, policyNumber:String, mrNumber:String, calc:Object,
  createdById:String, createdByEmail:String, createdByName:String, createdByRole:String,
  assignedBranchId:String, assignedBranchEmail:String, assignedBranchName:String, assignedAt:Date
}, { timestamps:true });
const Order = mongoose.model("Order", orderSchema);

const billSchema = new mongoose.Schema({
  billId:{type:String, unique:true, index:true}, orderId:String, orderRef:String, customerName:String, customerAddress:String,
  agencyName:String, agencyAddress:String, policyName:String, country:String, duration:String,
  net:Number, vat:Number, total:Number, discountAmount:Number, totalPayable:Number, payableInWords:String,
  createdById:String, createdByEmail:String
}, { timestamps:true });
const Bill = mongoose.model("Bill", billSchema);

const transporter = nodemailer.createTransport({
  service: process.env.MAIL_SERVICE || "gmail",
  auth: { user: process.env.MAIL_USER || "nextsure.xyz@gmail.com", pass: process.env.MAIL_PASS || "" },
});
async function sendMailSafe(options){
  if(!process.env.MAIL_PASS) return;
  transporter.sendMail(options).catch(err => console.log("Mail Error:", err.message));
}

async function uniqueOrderId(){
  for(let i=0;i<30;i++){
    const id = "NS" + Math.floor(100000 + Math.random()*900000);
    if(!(await Order.exists({ orderId:id }))) return id;
  }
  return "NS" + Date.now().toString().slice(-6);
}
async function uniqueBillId(){
  for(let i=0;i<50;i++){
    const id = "NS" + Math.floor(10000 + Math.random()*90000);
    if(!(await Bill.exists({ billId:id }))) return id;
  }
  return "NS" + Date.now().toString().slice(-5);
}
function n2w(num){
  num = Math.round(Number(num || 0));
  const a=["","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen"];
  const b=["","","Twenty","Thirty","Forty","Fifty","Sixty","Seventy","Eighty","Ninety"];
  const belowThousand=n=>{let s=""; if(n>=100){s+=a[Math.floor(n/100)]+" Hundred "; n%=100;} if(n>=20){s+=b[Math.floor(n/10)]+" "; n%=10;} if(n>0)s+=a[n]+" "; return s.trim();};
  if(num===0) return "Zero Taka Only";
  let s=""; const crore=Math.floor(num/10000000); if(crore){s+=belowThousand(crore)+" Crore "; num%=10000000;}
  const lakh=Math.floor(num/100000); if(lakh){s+=belowThousand(lakh)+" Lakh "; num%=100000;}
  const thousand=Math.floor(num/1000); if(thousand){s+=belowThousand(thousand)+" Thousand "; num%=1000;}
  if(num) s+=belowThousand(num)+" "; return (s.trim()+" Taka Only");
}

async function seedUsers(){
  const adminEmail = String(process.env.DEFAULT_ADMIN_EMAIL || process.env.ADMIN_EMAIL || "nextsure.xyz@gmail.com").toLowerCase().trim();
  const adminPassword = process.env.DEFAULT_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD || "admin123456";
  await User.findOneAndUpdate({ email:adminEmail }, { name:"Main Admin", email:adminEmail, phone:"+8801851008300", role:"main-admin", passwordHash:hashPassword(adminPassword), status:"active", address:"Road No. 126, Plot No. 39, Dhaka 1212" }, { upsert:true, new:true });
  const demo = [
    { name:"Prime Branch Admin", email:"branch@nextsure.xyz", phone:"+8801851008300", role:"branch-admin", branchName:"Prime Branch", address:"Dhaka", passwordHash:hashPassword("branch123"), status:"active" },
    { name:"Next Agency", email:"agency@nextsure.xyz", phone:"+8801851008300", role:"agency", agencyName:"Next Agency", address:"Dhaka", passwordHash:hashPassword("agency123"), status:"active" },
    { name:"Customer User", email:"customer@nextsure.xyz", phone:"+8801851008300", role:"customer", address:"Dhaka", passwordHash:hashPassword("customer123"), status:"active" }
  ];
  for(const u of demo){ await User.findOneAndUpdate({email:u.email}, {$setOnInsert:u}, {upsert:true}); }
  console.log(`✅ Main Admin ready: ${adminEmail} / ${adminPassword}`);
}

mongoose.connect(process.env.MONGO_URI, { dbName: process.env.DB_NAME || "nextsure" })
.then(async()=>{ console.log("✅ MongoDB Connected"); await seedUsers(); })
.catch(err=>console.error("❌ MongoDB Error:", err.message));

app.get("/api/health", (req,res)=>res.json({success:true, message:"NextSure API running"}));
app.post("/api/auth/login", async(req,res)=>{
  const email = String(req.body.email || "").toLowerCase().trim();
  const password = String(req.body.password || "");
  const user = await User.findOne({ email });
  if(!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) return res.status(401).json({success:false, message:"Invalid email or password"});
  if(user.status === "disabled") return res.status(403).json({success:false, message:"Your account is disabled"});
  const token = signToken({ id:String(user._id), role:user.role, email:user.email });
  res.json({success:true, token, user:publicUser(user)});
});
app.post("/api/auth/register", async(req,res)=>{
  const email = String(req.body.email || "").toLowerCase().trim();
  const password = String(req.body.password || "");
  const role = ["agency","customer"].includes(req.body.role) ? req.body.role : "customer";
  if(!/^\S+@\S+\.\S+$/.test(email) || password.length < 6) return res.status(400).json({success:false, message:"Valid email and 6+ character password required"});
  if(await User.exists({email})) return res.status(409).json({success:false, message:"This email already has an account"});
  const user = await User.create({ name:req.body.name || email.split("@")[0], email, phone:req.body.phone, address:req.body.address, role, agencyName:req.body.agencyName, passwordHash:hashPassword(password), status:"active" });
  const token = signToken({ id:String(user._id), role:user.role, email:user.email });
  res.json({success:true, token, user:publicUser(user)});
});
app.post("/api/auth/google", async(req,res)=>{
  const email = String(req.body.email || "").toLowerCase().trim();
  if(!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({success:false,message:"Google email not found"});
  let user = await User.findOne({email});
  if(!user) user = await User.create({ name:req.body.name || email.split("@")[0], email, photoURL:req.body.photoURL, provider:"google", role:"customer", status:"active" });
  const token = signToken({ id:String(user._id), role:user.role, email:user.email });
  res.json({success:true, token, user:publicUser(user)});
});
app.post("/api/auth/forgot-password", async(req,res)=>{
  const email=String(req.body.email||"").toLowerCase().trim();
  const user = await User.findOne({email});
  if(user){
    const code = Math.floor(100000 + Math.random()*900000).toString();
    user.resetCode = hashPassword(code); user.resetExpires = new Date(Date.now()+15*60*1000); await user.save();
    await sendMailSafe({ from:`"NextSure" <${process.env.MAIL_USER || "nextsure.xyz@gmail.com"}>`, to:email, subject:"NextSure password reset code", html:`Your reset code is <b>${code}</b>. It is valid for 15 minutes.` });
    console.log(`Password reset code for ${email}: ${code}`);
  }
  res.json({success:true, message:"If the email exists, reset instruction has been sent. Check server console in local mode."});
});
app.get("/api/auth/me", auth, (req,res)=>res.json({success:true, user:publicUser(req.user)}));
app.put("/api/auth/profile", auth, async(req,res)=>{
  const allowed = ["name","phone","address","agencyName","branchName"];
  for(const k of allowed) if(req.body[k] !== undefined) req.user[k] = req.body[k];
  await req.user.save(); res.json({success:true, user:publicUser(req.user)});
});
app.get("/api/users/branches", auth, requireRole("main-admin"), async(req,res)=>{
  const branches = await User.find({role:"branch-admin", status:"active"}).sort({name:1});
  res.json({success:true, branches:branches.map(publicUser)});
});

app.get("/api/users", auth, requireRole("main-admin"), async(req,res)=>{
  const role = String(req.query.role || "").trim();
  const q = role ? { role } : { role: { $in:["branch-admin","agency","customer"] } };
  const users = await User.find(q).sort({role:1, name:1, createdAt:-1});
  res.json({ success:true, users:users.map(publicUser) });
});

app.post("/api/users", auth, requireRole("main-admin"), async(req,res)=>{
  const email = String(req.body.email || "").toLowerCase().trim();
  const password = String(req.body.password || "");
  const role = ["branch-admin","agency","customer"].includes(req.body.role) ? req.body.role : "customer";
  if(!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({success:false,message:"Valid email required"});
  if(password.length < 6) return res.status(400).json({success:false,message:"Password minimum 6 character required"});
  if(await User.exists({email})) return res.status(409).json({success:false,message:"This email already exists"});
  const user = await User.create({
    name:req.body.name || email.split("@")[0], email, phone:req.body.phone, address:req.body.address,
    role, branchName:req.body.branchName, agencyName:req.body.agencyName,
    passwordHash:hashPassword(password), status:req.body.status || "active"
  });
  res.json({success:true,user:publicUser(user)});
});

app.put("/api/users/:id", auth, requireRole("main-admin"), async(req,res)=>{
  const user = await User.findById(req.params.id);
  if(!user) return res.status(404).json({success:false,message:"User not found"});
  if(user.role === "main-admin") return res.status(403).json({success:false,message:"Main admin cannot be edited here"});
  ["name","phone","address","branchName","agencyName","status"].forEach(k=>{ if(req.body[k] !== undefined) user[k] = req.body[k]; });
  if(["branch-admin","agency","customer"].includes(req.body.role)) user.role = req.body.role;
  if(req.body.email){
    const email = String(req.body.email).toLowerCase().trim();
    if(!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({success:false,message:"Valid email required"});
    user.email = email;
  }
  if(req.body.password){
    if(String(req.body.password).length < 6) return res.status(400).json({success:false,message:"Password minimum 6 character required"});
    user.passwordHash = hashPassword(req.body.password);
  }
  await user.save();
  res.json({success:true,user:publicUser(user)});
});

app.delete("/api/users/:id", auth, requireRole("main-admin"), async(req,res)=>{
  const user = await User.findById(req.params.id);
  if(!user) return res.status(404).json({success:false,message:"User not found"});
  if(user.role === "main-admin") return res.status(403).json({success:false,message:"Main admin cannot be deleted"});
  await User.findByIdAndDelete(req.params.id);
  res.json({success:true});
});

app.post("/api/save-order", auth, upload.single("passportFile"), async(req,res)=>{
  try{
    const body=req.body; let calc={}; try{ if(body.calc) calc=JSON.parse(body.calc); }catch(e){}
    const orderId = body.orderId && !(await Order.exists({orderId:body.orderId})) ? body.orderId : await uniqueOrderId();
    const order = await Order.create({
      orderId, customerName:body.customerName, contact:body.contact, email:body.email || req.user.email, dob:body.dob,
      age:calc.age || body.age, country:body.country, occupation:body.occupation, travelDate:body.travelDate, address:body.address,
      company:body.company, plan:calc.plan || body.plan, duration:calc.days || body.duration, multiplier:calc.multiplier || body.multiplier,
      offer:calc.adminDiscount || body.offer, total:calc.totalPayable || body.total, passportFile:req.file ? `/uploads/${req.file.filename}` : null,
      calc, createdById:String(req.user._id), createdByEmail:req.user.email, createdByName:req.user.name, createdByRole:req.user.role
    });
    await sendMailSafe({from:`"NextSure" <${process.env.MAIL_USER || "nextsure.xyz@gmail.com"}>`, to:order.email, subject:`NextSure order received - ${order.orderId}`, html:`<h2>Hello ${order.customerName}</h2><p>Your order <b>${order.orderId}</b> has been received.</p><p>Total: ৳${order.total||0}</p>`});
    res.json({success:true, message:"Order saved", order});
  }catch(err){ res.status(500).json({success:false,message:err.message}); }
});
app.get("/api/get-orders", auth, async(req,res)=>{
  const all = await Order.find().sort({createdAt:-1});
  res.json(all.filter(o=>canSeeOrder(req.user,o)));
});
app.get("/api/orders/:orderId", auth, async(req,res)=>{
  const order=await Order.findOne({orderId:req.params.orderId});
  if(!order) return res.status(404).json({success:false,message:"Order not found"});
  if(!canSeeOrder(req.user,order)) return res.status(403).json({success:false,message:"Permission denied"});
  res.json({success:true, order});
});
app.post("/api/orders/update", auth, upload.single("policyPdf"), async(req,res)=>{
  const order=await Order.findOne({orderId:req.body.orderId});
  if(!order) return res.status(404).json({success:false,message:"Order not found"});
  if(req.user.role === "branch-admin"){
    if(!canSeeOrder(req.user, order)) return res.status(403).json({success:false,message:"Permission denied"});
    ["policyNumber","mrNumber","status"].forEach(k=>{ if(req.body[k]!==undefined) order[k]=req.body[k]; });
    if(req.file) order.policyPdf = `/uploads/${req.file.filename}`;
  } else if(req.user.role === "main-admin"){
    const fields=["customerName","contact","email","dob","age","country","occupation","travelDate","address","company","plan","duration","multiplier","offer","total","status","policyNumber","mrNumber"];
    fields.forEach(k=>{ if(req.body[k]!==undefined) order[k]=req.body[k]; });
    if(req.body.calc){ try{ order.calc = JSON.parse(req.body.calc); }catch(e){} }
    // Main Admin will not upload policy PDF here. Policy PDF upload is branch-admin only.
  } else {
    if(String(order.createdById)!==String(req.user._id)) return res.status(403).json({success:false,message:"Permission denied"});
    ["customerName","contact","email","address","travelDate"].forEach(k=>{ if(req.body[k]!==undefined) order[k]=req.body[k]; });
  }
  await order.save(); res.json({success:true, order});
});
app.post("/api/update-status", auth, requireRole("main-admin","branch-admin"), async(req,res)=>{
  const order=await Order.findOne({orderId:req.body.orderId});
  if(!order) return res.status(404).json({success:false,message:"Order not found"});
  if(req.user.role === "branch-admin" && !canSeeOrder(req.user,order)) return res.status(403).json({success:false,message:"Permission denied"});
  order.status = req.body.status || order.status; await order.save(); res.json({success:true, order});
});
app.post("/api/delete-order", auth, requireRole("main-admin"), async(req,res)=>{ await Order.findOneAndDelete({orderId:req.body.orderId}); res.json({success:true}); });
app.post("/api/orders/assign-branch", auth, requireRole("main-admin"), async(req,res)=>{
  const order=await Order.findOne({orderId:req.body.orderId}); const branch=await User.findById(req.body.branchId);
  if(!order || !branch || branch.role!=="branch-admin") return res.status(404).json({success:false,message:"Order or branch not found"});
  order.assignedBranchId=String(branch._id); order.assignedBranchEmail=branch.email; order.assignedBranchName=branch.branchName || branch.name; order.assignedAt=new Date(); await order.save();
  res.json({success:true, order});
});
async function createBillFromOrder(order, adminUser){
  const calc=order.calc || {}; const totalPayable = Number(calc.totalPayable || order.total || 0);
  return await Bill.create({
    billId: await uniqueBillId(), orderId:order.orderId, orderRef:String(order._id), customerName:order.createdByRole==="agency"?"":order.customerName,
    customerAddress:order.createdByRole==="agency"?"":order.address, agencyName:order.createdByRole==="agency"?order.createdByName:"", agencyAddress:order.createdByRole==="agency"?order.address:"",
    policyName:calc.plan || order.plan, country:order.country, duration:calc.days || order.duration,
    net:Number(calc.discountNet || calc.net || 0), vat:Number(calc.vat || 0), total:Number(calc.gross || totalPayable), discountAmount:Number(calc.specialDiscountAmount || 0), totalPayable,
    payableInWords:n2w(totalPayable), createdById:String(adminUser._id), createdByEmail:adminUser.email
  });
}
app.post("/api/bills/create", auth, requireRole("main-admin"), async(req,res)=>{
  const order=await Order.findOne({orderId:req.body.orderId});
  if(!order) return res.status(404).json({success:false,message:"Order not found"});
  const bill = await createBillFromOrder(order, req.user);
  res.json({success:true,bill,url:`${CLIENT_URL}/bill.html?id=${bill.billId}`});
});
app.post("/api/bills/create-bulk", auth, requireRole("main-admin"), async(req,res)=>{
  const ids = Array.isArray(req.body.orderIds) ? req.body.orderIds.map(x=>String(x).trim()).filter(Boolean) : [];
  if(!ids.length) return res.status(400).json({success:false,message:"Select at least one Order ID"});
  const orders = await Order.find({ orderId: { $in: ids } });
  const found = new Set(orders.map(o=>o.orderId));
  const missing = ids.filter(id=>!found.has(id));
  const bills=[];
  for(const order of orders){ const bill=await createBillFromOrder(order, req.user); bills.push({bill,url:`${CLIENT_URL}/bill.html?id=${bill.billId}`}); }
  res.json({success:true,count:bills.length,bills,missing});
});
app.get("/api/bills/:billId", async(req,res)=>{ const bill=await Bill.findOne({billId:req.params.billId}); if(!bill) return res.status(404).json({success:false,message:"Bill not found"}); res.json({success:true,bill}); });

app.get("/", (req,res)=>res.sendFile(path.join(__dirname,"public","index.html")));
app.listen(PORT, ()=>console.log(`🚀 Server running at port: ${PORT}`));
