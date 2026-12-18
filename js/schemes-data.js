/* ==========================================================================
   SETU — Scheme dataset
   Each scheme carries structured eligibility criteria the matching
   engine (js/engine.js) scores a citizen profile against.
   ========================================================================== */
const DEFAULT_SCHEMES = [
  {
    id: "pm-kisan",
    name: "PM-KISAN Income Support",
    ministry: "Ministry of Agriculture & Farmers Welfare",
    category: "Agriculture",
    tags: ["farmer", "income support", "rural"],
    summary: "Direct annual income support paid in three instalments to landholding farmer families.",
    benefits: [
      "₹6,000 per year paid in three instalments of ₹2,000",
      "Amount transferred directly to bank account (DBT)",
      "No repayment required — it is not a loan"
    ],
    documents: ["Aadhaar card", "Land ownership records", "Bank passbook", "Farmer registration ID"],
    process: "Apply online through the PM-KISAN portal or visit the nearest Common Service Centre with your land records.",
    criteria: { minAge: 18, occupation: ["farmer"], maxIncome: 1000000, states: "all" }
  },
  {
    id: "ayushman-bharat",
    name: "Ayushman Bharat — PM Jan Arogya Yojana",
    ministry: "Ministry of Health & Family Welfare",
    category: "Health",
    tags: ["health insurance", "hospitalisation", "family"],
    summary: "Health cover for secondary and tertiary hospitalisation for economically vulnerable families.",
    benefits: [
      "Cashless cover up to ₹5 lakh per family per year",
      "Covers pre-existing conditions from day one",
      "Cashless treatment at empanelled hospitals nationwide"
    ],
    documents: ["Aadhaar card", "Ration card", "SECC household verification", "Income certificate"],
    process: "Check eligibility on the PM-JAY portal using your ration or Aadhaar number, then collect your e-card from a nearby empanelled hospital or CSC.",
    criteria: { maxIncome: 250000, states: "all" }
  },
  {
    id: "pmay-urban",
    name: "PM Awas Yojana — Urban",
    ministry: "Ministry of Housing & Urban Affairs",
    category: "Housing",
    tags: ["housing", "urban", "first home"],
    summary: "Interest subsidy and support to help low and middle income urban households own a home.",
    benefits: [
      "Interest subsidy of up to 6.5% on home loans",
      "Support for construction or purchase of a first home",
      "Additional support for economically weaker sections"
    ],
    documents: ["Aadhaar card", "Income certificate", "Proof of no existing pucca house", "Bank loan sanction letter"],
    process: "Apply through the PMAY-Urban portal or your municipal corporation office with income proof and property documents.",
    criteria: { maxIncome: 1800000, states: "urban", occupation: ["salaried", "self-employed", "unemployed", "homemaker"] }
  },
  {
    id: "pmay-gramin",
    name: "PM Awas Yojana — Gramin",
    ministry: "Ministry of Rural Development",
    category: "Housing",
    tags: ["housing", "rural"],
    summary: "Financial assistance for rural households to build a pucca house.",
    benefits: [
      "₹1.2 lakh assistance in plain areas, ₹1.3 lakh in hilly/difficult areas",
      "Convergence with MGNREGA for construction labour wages",
      "Support for toilet construction under Swachh Bharat Mission"
    ],
    documents: ["Aadhaar card", "SECC data verification", "Bank account details", "Job card (if available)"],
    process: "Names are drawn from the Awaas+ survey list; verify and apply through your Gram Panchayat.",
    criteria: { maxIncome: 300000, states: "rural" }
  },
  {
    id: "nsp-post-matric",
    name: "Post-Matric Scholarship for SC/ST/OBC Students",
    ministry: "Ministry of Social Justice & Empowerment",
    category: "Education",
    tags: ["scholarship", "student", "higher education"],
    summary: "Financial assistance for SC, ST, OBC and EWS students pursuing post-matriculation studies.",
    benefits: [
      "Full tuition fee reimbursement at government-notified rates",
      "Monthly maintenance allowance",
      "Additional support for hostellers"
    ],
    documents: ["Caste certificate", "Income certificate", "Previous mark sheet", "Institution fee receipt", "Bank passbook"],
    process: "Apply through the National Scholarship Portal (NSP) before the annual deadline with your institution's verification.",
    criteria: { minAge: 16, maxAge: 30, category: ["SC", "ST", "OBC", "EWS"], maxIncome: 250000, occupation: ["student"] }
  },
  {
    id: "beti-bachao",
    name: "Sukanya Samriddhi Yojana",
    ministry: "Ministry of Women & Child Development",
    category: "Women & Child",
    tags: ["girl child", "savings", "education"],
    summary: "A small savings scheme for the education and marriage expenses of a girl child.",
    benefits: [
      "Attractive fixed interest rate, revised quarterly",
      "Tax benefits under Section 80C",
      "Partial withdrawal allowed for higher education at age 18"
    ],
    documents: ["Girl child's birth certificate", "Guardian's ID proof", "Address proof"],
    process: "Open an account at any post office or authorised bank branch in the girl child's name before she turns 10.",
    criteria: { gender: ["female"], maxAge: 10, states: "all" }
  },
  {
    id: "pmuy",
    name: "PM Ujjwala Yojana",
    ministry: "Ministry of Petroleum & Natural Gas",
    category: "Women & Child",
    tags: ["lpg", "household", "women"],
    summary: "Free LPG gas connection for women from below-poverty-line households.",
    benefits: [
      "Free LPG connection with first cylinder and stove support",
      "Reduces dependency on unsafe cooking fuel",
      "Priority for SC/ST and other vulnerable households"
    ],
    documents: ["Aadhaar card", "BPL ration card", "Bank passbook", "Passport-size photograph"],
    process: "Apply at the nearest LPG distributor or through the Ujjwala portal with your BPL documentation.",
    criteria: { gender: ["female"], maxIncome: 150000, minAge: 18 }
  },
  {
    id: "mudra-yojana",
    name: "Pradhan Mantri MUDRA Yojana",
    ministry: "Ministry of Finance",
    category: "Business & MSME",
    tags: ["business loan", "self-employed", "msme"],
    summary: "Collateral-free loans to non-corporate, non-farm small and micro enterprises.",
    benefits: [
      "Loans up to ₹20 lakh under Shishu, Kishor and Tarun categories",
      "No collateral required",
      "Available for manufacturing, trading and service businesses"
    ],
    documents: ["Business plan", "Aadhaar & PAN card", "Bank statements", "Address proof of business"],
    process: "Approach any nationalised bank, RRB, cooperative bank or NBFC with your business plan and KYC documents.",
    criteria: { minAge: 18, occupation: ["self-employed", "unemployed"], maxIncome: 2000000 }
  },
  {
    id: "stand-up-india",
    name: "Stand-Up India",
    ministry: "Ministry of Finance",
    category: "Business & MSME",
    tags: ["business loan", "women", "sc/st"],
    summary: "Bank loans for greenfield enterprises set up by women or SC/ST entrepreneurs.",
    benefits: [
      "Loans between ₹10 lakh and ₹1 crore",
      "Covers 75% of the project cost",
      "Handholding support for loan application and compliance"
    ],
    documents: ["Caste certificate (if applicable)", "Project report", "Aadhaar & PAN card", "Address proof"],
    process: "Apply through the Stand-Up India portal or directly at a scheduled commercial bank branch.",
    criteria: { minAge: 18, category: ["SC", "ST", "General"], gender: ["female", "male"], occupation: ["self-employed", "unemployed"] }
  },
  {
    id: "nps-senior",
    name: "Indira Gandhi National Old Age Pension Scheme",
    ministry: "Ministry of Rural Development",
    category: "Senior Citizen",
    tags: ["pension", "senior citizen", "bpl"],
    summary: "Monthly pension for senior citizens living below the poverty line.",
    benefits: [
      "Monthly pension of ₹200–₹500 depending on age band",
      "Additional top-up from several state governments",
      "Direct bank or post office transfer"
    ],
    documents: ["Age proof", "BPL certificate", "Bank/post office account", "Aadhaar card"],
    process: "Apply through your Gram Panchayat or municipal welfare office with age and income proof.",
    criteria: { minAge: 60, maxIncome: 150000, states: "all" }
  },
  {
    id: "atal-pension",
    name: "Atal Pension Yojana",
    ministry: "Ministry of Finance",
    category: "Senior Citizen",
    tags: ["pension", "retirement savings", "unorganised sector"],
    summary: "A guaranteed pension scheme for workers in the unorganised sector.",
    benefits: [
      "Guaranteed monthly pension of ₹1,000 to ₹5,000 after age 60",
      "Government co-contribution for eligible early subscribers",
      "Spouse continues to receive pension after subscriber's demise"
    ],
    documents: ["Aadhaar card", "Bank account", "Mobile number"],
    process: "Enrol through your bank or post office savings account; contributions are auto-debited monthly.",
    criteria: { minAge: 18, maxAge: 40, occupation: ["self-employed", "unemployed", "farmer"] }
  },
  {
    id: "pmegp",
    name: "PM Employment Generation Programme",
    ministry: "Ministry of MSME",
    category: "Employment",
    tags: ["self-employment", "youth", "subsidy"],
    summary: "Credit-linked subsidy to set up new micro-enterprises and generate self-employment.",
    benefits: [
      "Subsidy of 15–35% of project cost depending on category and area",
      "Bank finances the remaining project cost as a term loan",
      "Covers manufacturing and service sector ventures"
    ],
    documents: ["Educational certificate (8th pass minimum)", "Project report", "Aadhaar & PAN card"],
    process: "Apply online via the PMEGP e-portal; applications are routed through KVIC, KVIB or the District Industries Centre.",
    criteria: { minAge: 18, education: ["8th pass", "10th pass", "12th pass", "graduate", "postgraduate"], occupation: ["unemployed", "self-employed"] }
  },
  {
    id: "nsap-disability",
    name: "Indira Gandhi National Disability Pension Scheme",
    ministry: "Ministry of Rural Development",
    category: "Disability",
    tags: ["disability", "pension", "bpl"],
    summary: "Monthly pension for persons with severe or multiple disabilities from BPL households.",
    benefits: [
      "Monthly pension of ₹300–₹500 depending on age",
      "State top-ups in several regions",
      "Priority access to assistive devices under ADIP scheme"
    ],
    documents: ["Disability certificate (40% or above)", "BPL certificate", "Age proof", "Bank account"],
    process: "Apply at your Gram Panchayat/ward office with a disability certificate issued by a government hospital.",
    criteria: { disability: true, maxIncome: 150000, minAge: 18, maxAge: 79 }
  },
  {
    id: "adip",
    name: "Assistance to Disabled Persons (ADIP) Scheme",
    ministry: "Ministry of Social Justice & Empowerment",
    category: "Disability",
    tags: ["disability", "assistive devices"],
    summary: "Financial assistance for procuring durable, modern assistive aids and appliances.",
    benefits: [
      "Free or subsidised wheelchairs, hearing aids, tricycles and prosthetics",
      "Cost fully covered for those below the income threshold, partly subsidised above it",
      "Camps organised periodically for on-the-spot device fitting"
    ],
    documents: ["Disability certificate", "Income certificate", "Aadhaar card"],
    process: "Apply through an ADIP-empanelled implementing agency or at a device distribution camp in your district.",
    criteria: { disability: true, maxIncome: 300000 }
  },
  {
    id: "pm-svanidhi",
    name: "PM SVANidhi",
    ministry: "Ministry of Housing & Urban Affairs",
    category: "Business & MSME",
    tags: ["street vendor", "micro credit", "urban"],
    summary: "Working capital loans for street vendors to restart and grow their small businesses.",
    benefits: [
      "Collateral-free working capital loan up to ₹50,000 across three cycles",
      "Interest subsidy of 7% on timely repayment",
      "Cashback on digital transactions"
    ],
    documents: ["Vending certificate or letter of recommendation", "Aadhaar card", "Bank account"],
    process: "Apply through the PM SVANidhi portal or your Urban Local Body with vendor identification.",
    criteria: { minAge: 18, occupation: ["self-employed"], states: "urban" }
  },
  {
    id: "nsp-merit",
    name: "National Means-cum-Merit Scholarship",
    ministry: "Ministry of Education",
    category: "Education",
    tags: ["scholarship", "school", "merit"],
    summary: "Scholarship for meritorious students from economically weaker sections to prevent school dropout.",
    benefits: [
      "₹12,000 per year from class 9 to class 12",
      "Paid directly into the student's bank account",
      "Renewed each year based on academic performance"
    ],
    documents: ["Income certificate", "Previous year mark sheet", "Bank passbook", "Aadhaar card"],
    process: "Apply through the National Scholarship Portal after clearing the state-level selection test.",
    criteria: { minAge: 13, maxAge: 18, maxIncome: 150000, occupation: ["student"] }
  },
  {
    id: "kcc",
    name: "Kisan Credit Card",
    ministry: "Ministry of Agriculture & Farmers Welfare",
    category: "Agriculture",
    tags: ["farmer", "credit", "crop loan"],
    summary: "Short-term credit for farmers to meet crop production and allied agricultural needs.",
    benefits: [
      "Flexible credit limit based on land holding and crop pattern",
      "Interest subvention bringing effective rate to around 4% on timely repayment",
      "Also covers post-harvest and allied activities like dairy and fisheries"
    ],
    documents: ["Land records", "Aadhaar & PAN card", "Bank account", "Passport-size photograph"],
    process: "Apply at any bank branch or through the KCC section of the PM-KISAN portal.",
    criteria: { minAge: 18, occupation: ["farmer"], states: "all" }
  },
  {
    id: "one-stop-women",
    name: "One Stop Centre Scheme (Sakhi)",
    ministry: "Ministry of Women & Child Development",
    category: "Women & Child",
    tags: ["women safety", "support services"],
    summary: "Integrated support and assistance to women affected by violence under one roof.",
    benefits: [
      "Medical, legal, police and psychosocial support at a single centre",
      "Temporary shelter for up to five days",
      "24x7 helpline access"
    ],
    documents: ["No documents required for emergency access"],
    process: "Walk in to the nearest One Stop Centre or call the Women Helpline 181 for immediate assistance.",
    criteria: { gender: ["female"], states: "all" }
  }
];

// Human-readable option lists used by the eligibility form (js kept in sync)
const OPTIONS = {
  states: ["All India", "Urban area", "Rural area"],
  categories: ["General", "OBC", "SC", "ST", "EWS"],
  occupations: ["Farmer", "Student", "Salaried", "Self-employed", "Unemployed", "Homemaker", "Senior Citizen"],
  education: ["Below 8th", "8th pass", "10th pass", "12th pass", "Graduate", "Postgraduate"],
  genders: ["Female", "Male", "Other"]
};
