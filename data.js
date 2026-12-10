/* CA Compass — reference data (ICAI current/new scheme paper structure)
   Topic lists are chapter-level checkpoints, editable by the user in Settings. */
(function (global) {
  'use strict';

  const RAW = {
    foundation: {
      label: 'CA Foundation',
      short: 'Foundation',
      examMonths: ['January', 'May', 'September'],
      note: '4 papers · 100 marks each · Jan / May / Sep attempt',
      papers: [
        {
          id: 'f1', no: 'Paper 1', name: 'Accounting', short: 'Accounting', group: 'Foundation',
          sections: [
            { name: 'Core accounting', topics: ['Introduction to Accounting', 'Basics of Accounting & Accounting Equations', 'Journal and Ledger', 'Trial Balance', 'Depreciation', 'Bills of Exchange', 'Bank Reconciliation Statement'] },
            { name: 'Advanced accounting', topics: ['Inventory Valuation', 'Partnership Accounting', 'Incomplete Records', 'Not-for-Profit Organisations', 'Preparation of Financial Statements', 'Accounting for GST', 'Computerised Accounting'] }
          ]
        },
        {
          id: 'f2', no: 'Paper 2', name: 'Business Laws', short: 'Business Laws', group: 'Foundation',
          sections: [
            { name: 'Contract law', topics: ['Nature & Scope of Business Law', 'Indian Contract Act — Basics', 'Offer and Acceptance', 'Consideration and Capacity', 'Free Consent & Legality', 'Performance and Breach of Contract', 'Contingent and Quasi Contracts', 'Indemnity and Guarantee', 'Bailment and Pledge', 'Agency'] },
            { name: 'Other laws', topics: ['Sale of Goods Act', 'Partnership Act', 'Companies Act — Introduction', 'Limited Liability Partnership', 'Consumer Protection Act', 'Negotiable Instruments Act'] }
          ]
        },
        {
          id: 'f3', no: 'Paper 3', name: 'Quantitative Aptitude', short: 'Quant. Aptitude', group: 'Foundation',
          sections: [
            { name: 'Business Mathematics (40 marks)', topics: ['Ratio, Proportion, Indices & Logarithms', 'Equations', 'Linear Inequalities', 'Mathematics of Finance', 'Permutations & Combinations', 'Sequence and Series', 'Sets, Relations & Functions', 'Differential & Integral Calculus'] },
            { name: 'Logical Reasoning (20 marks)', topics: ['Number Series, Coding & Decoding, Odd Man Out', 'Direction Tests', 'Seating Arrangements', 'Blood Relations'] },
            { name: 'Statistics (40 marks)', topics: ['Statistical Representation & Sampling', 'Central Tendency & Dispersion', 'Probability', 'Theoretical Distributions', 'Correlation and Regression', 'Index Numbers'] }
          ]
        },
        {
          id: 'f4', no: 'Paper 4', name: 'Business Economics', short: 'Business Economics', group: 'Foundation',
          sections: [
            { name: 'Micro economics', topics: ['Nature & Scope of Business Economics', 'Theory of Demand and Supply', 'Theory of Production and Cost', 'Price Determination in Different Markets', 'Business Cycles'] },
            { name: 'Macro & international', topics: ['Determination of National Income', 'Public Finance', 'Money Market', 'International Trade', 'Indian Economy'] }
          ]
        }
      ]
    },

    intermediate: {
      label: 'CA Intermediate',
      short: 'Intermediate',
      examMonths: ['January', 'May', 'September'],
      note: '6 papers · 2 groups · 100 marks each · 40% per paper / 50% aggregate',
      papers: [
        {
          id: 'i1', no: 'Paper 1', name: 'Advanced Accounting', short: 'Advanced Accounting', group: 'Group I',
          sections: [
            { name: 'Standards & combinations', topics: ['Accounting Standards & Ind AS Framework', 'Business Combinations', 'Consolidated Financial Statements', 'Accounting for Investments', 'Accounting for Employee Benefits', 'Share Based Payments', 'Accounting for Income Tax', 'Government Grants'] },
            { name: 'Specific entities & situations', topics: ['Accounting for Leases', 'Financial Instruments', 'Foreign Currency Transactions', 'Corporate Restructuring', 'Liquidation of Companies', 'Partnership — Reconstitution & Dissolution', 'Not-for-Profit Organisations', 'Branch Accounting including Foreign Branches'] }
          ]
        },
        {
          id: 'i2', no: 'Paper 2', name: 'Corporate and Other Laws', short: 'Corporate Laws', group: 'Group I',
          sections: [
            { name: 'Part I — Company Law & LLP (70 marks)', topics: ['Incorporation of a Company', 'Share Capital and Debentures', 'Company Management & Administration', 'Corporate Governance', 'Winding Up of Companies', 'Limited Liability Partnership Act'] },
            { name: 'Part II — Other Laws (30 marks)', topics: ['FEMA and FDI', 'Competition Act', 'Securities Laws & SEBI', 'Insolvency and Bankruptcy Code', 'Prevention of Money Laundering Act', 'Consumer Protection & RTI'] }
          ]
        },
        {
          id: 'i3', no: 'Paper 3', name: 'Taxation', short: 'Taxation', group: 'Group I',
          sections: [
            { name: 'Section A — Income-tax Law (50 marks)', topics: ['Income-tax Framework & Residential Status', 'Exemptions and Deductions', 'Income from Salary', 'Income from House Property', 'Profits & Gains of Business or Profession', 'Capital Gains', 'Income from Other Sources', 'Set-off & Carry Forward of Losses', 'Computation of Total Income & Tax', 'TDS, TCS & Advance Tax', 'Returns and Assessment'] },
            { name: 'Section B — GST (50 marks)', topics: ['GST Framework & Registration', 'Supply — Taxable, Exempt, Composite, Mixed', 'Time and Place of Supply', 'Valuation under GST', 'Input Tax Credit', 'Returns & Payment of Tax', 'Refunds & E-way Bills'] }
          ]
        },
        {
          id: 'i4', no: 'Paper 4', name: 'Cost and Management Accounting', short: 'Cost & Mgmt Accounting', group: 'Group II',
          sections: [
            { name: 'Cost accounting', topics: ['Cost Concepts & Classification', 'Material Cost', 'Employee Cost & Direct Expenses', 'Overheads', 'Activity Based Costing', 'Cost Accounting Systems', 'Unit & Batch Costing', 'Job & Contract Costing', 'Process & Operation Costing', 'Joint Products & By-products', 'Service Costing'] },
            { name: 'Management accounting', topics: ['Standard Costing & Variance Analysis', 'Marginal Costing & CVP Analysis', 'Budget and Budgetary Control', 'Performance Management & KPIs'] }
          ]
        },
        {
          id: 'i5', no: 'Paper 5', name: 'Auditing and Ethics', short: 'Auditing & Ethics', group: 'Group II',
          sections: [
            { name: 'Audit', topics: ['Audit Framework & Standards', 'Audit Planning & Documentation', 'Internal Control & Risk Assessment', 'Audit Evidence', 'Audit Procedures & Assertions', 'Audit of Receivables, Payables & Inventory', 'Audit of Companies and Banks', 'Audit Reports', 'Auditing through Computers / CAATs', 'CARO & Companies Audit'] },
            { name: 'Ethics', topics: ['Professional Ethics for Chartered Accountants', 'Quality Control & Peer Review'] }
          ]
        },
        {
          id: 'i6', no: 'Paper 6', name: 'Financial Management and Strategic Management', short: 'FM & SM', group: 'Group II',
          sections: [
            { name: 'Section A — Financial Management (50 marks)', topics: ['Financial Management Framework', 'Time Value of Money', 'Cost of Capital', 'Capital Budgeting', 'Capital Structure & Leverage', 'Working Capital Management', 'Dividend Policy', 'Financial Ratios & Cash Flow Analysis'] },
            { name: 'Section B — Strategic Management (50 marks)', topics: ['Strategic Management Framework', 'External & Internal Analysis', 'Strategic Options & Choices', 'Corporate Governance & Business Ethics', 'Strategy Implementation, Evaluation & Control'] }
          ]
        }
      ]
    },

    final: {
      label: 'CA Final',
      short: 'Final',
      examMonths: ['May', 'November'],
      note: '6 papers · 2 groups · 100 marks each · 40% per paper / 50% aggregate',
      papers: [
        {
          id: 'p1', no: 'Paper 1', name: 'Financial Reporting', short: 'Financial Reporting', group: 'Group I',
          sections: [
            { name: 'Standards & measurement', topics: ['Ind AS Framework & First-time Adoption', 'Property, Plant & Equipment and Impairment', 'Financial Instruments', 'Fair Value Measurement', 'Revenue from Contracts with Customers', 'Employee Benefits & Share-based Payment', 'Income Taxes under Ind AS'] },
            { name: 'Reporting & consolidation', topics: ['Consolidated Financial Statements', 'Business Combinations', 'Foreign Currency Translation', 'Leases', 'Segment Reporting & Related Party Disclosures', 'Earnings Per Share', 'Statement of Cash Flows'] }
          ]
        },
        {
          id: 'p2', no: 'Paper 2', name: 'Advanced Financial Management', short: 'Advanced FM', group: 'Group I',
          sections: [
            { name: 'Investment & financing', topics: ['Role of Finance & Financial Strategy', 'Investment Appraisal & Project Finance', 'Cost of Capital & Capital Structure', 'Dividend Policy', 'Working Capital Management', 'Mergers, Acquisitions & Corporate Restructuring'] },
            { name: 'Valuation & risk', topics: ['Business Valuation', 'Risk Management & Derivatives', 'Portfolio Management', 'International Financial Management', 'Leasing & Hire Purchase', 'Options and Futures'] }
          ]
        },
        {
          id: 'p3', no: 'Paper 3', name: 'Advanced Auditing, Assurance and Professional Ethics', short: 'Adv. Auditing', group: 'Group I',
          sections: [
            { name: 'Auditing & assurance', topics: ['Auditing Standards & Assurance Framework', 'Audit Planning, Risk & Internal Control', 'Audit Evidence & Documentation', 'Audit of Specific Financial Statement Items', 'Audit of Banks, NBFCs & Insurance Companies', 'CARO & Audit of Companies', 'Internal Audit & Management Audit', 'Audit Reports & Certified Value Added Reporting'] },
            { name: 'Quality & ethics', topics: ['Quality Control, Peer Review & Inspection', 'Professional Ethics & Independence', 'Computer Assisted Audit Techniques', 'Due Diligence & Forensic Audit'] }
          ]
        },
        {
          id: 'p4', no: 'Paper 4', name: 'Direct Tax Laws and International Taxation', short: 'Direct Tax', group: 'Group II',
          sections: [
            { name: 'Direct tax', topics: ['Income-tax Framework & Residential Status', 'Income from Salary', 'Income from House Property', 'Profits & Gains of Business or Profession', 'Capital Gains & Other Sources', 'Deductions, Set-off & Carry Forward', 'Computation of Income & Tax Liability', 'TDS, TCS & Advance Tax', 'Filing of Returns & Assessment Procedures', 'Appeals, Revisions & Penalties'] },
            { name: 'International taxation', topics: ['International Taxation — Basics', 'Double Taxation Avoidance Agreements', 'Transfer Pricing', 'GAAR & Black Money Law', 'Cross-border Taxation & BEPS'] }
          ]
        },
        {
          id: 'p5', no: 'Paper 5', name: 'Indirect Tax Laws', short: 'Indirect Tax', group: 'Group II',
          sections: [
            { name: 'GST', topics: ['GST Framework & Registration', 'Scope of Supply & Time of Supply', 'Place of Supply', 'Valuation under GST', 'Input Tax Credit & its Reversal', 'Returns, Payment & Refunds', 'Exemptions & Composite/Mixed Supply'] },
            { name: 'Customs & FTP', topics: ['Customs Duty — Framework & Valuation', 'Customs Procedures & Duty Drawback', 'Foreign Trade Policy & Export Import Procedures'] }
          ]
        },
        {
          id: 'p6', no: 'Paper 6', name: 'Integrated Business Solutions', short: 'IBS', group: 'Group II',
          sections: [
            { name: 'Section A — Corporate and Economic Laws', topics: ['Company Law & Corporate Governance', 'Securities & Competition Laws', 'Insolvency & Bankruptcy Code', 'FEMA & Cross-border Regulations', 'Economic Laws & Business Ethics'] },
            { name: 'Section B — Strategic Cost & Performance Management', topics: ['Strategic Cost Management', 'Activity Based Costing & Target Costing', 'Balanced Scorecard & Performance Measurement', 'Budgeting & Control in Strategic Context'] },
            { name: 'Case study', topics: ['Multidisciplinary Case Study — Practice Set 1', 'Multidisciplinary Case Study — Practice Set 2', 'Open Book Exam Strategy & Presentation'] }
          ]
        }
      ]
    }
  };

  // Expand raw syllabus into flat topic objects with stable ids.
  const SYLLABUS = {};
  Object.keys(RAW).forEach(function (level) {
    const lvl = RAW[level];
    lvl.papers.forEach(function (paper) {
      paper.topics = [];
      paper.sections.forEach(function (section, si) {
        section.topics.forEach(function (name, ti) {
          paper.topics.push({ id: paper.id + '-' + si + '-' + ti, name: name, section: section.name, paperId: paper.id, level: level });
        });
      });
    });
    SYLLABUS[level] = lvl;
  });

  const STATUS = {
    'not-started': { label: 'Not started', color: 'slate' },
    'in-progress': { label: 'In progress', color: 'blue' },
    'completed':   { label: 'Completed', color: 'green' },
    'revision':    { label: 'Needs revision', color: 'amber' }
  };

  const REVISION_OFFSETS = [3, 10, 30];

  function defaultState() {
    return {
      version: 1,
      profile: {
        name: '',
        level: 'intermediate',
        attempt: 'May 2027',
        examDate: '2027-05-01',
        dailyGoalMinutes: 180,
        subjectsPerDay: 3,
        groups: ['Group I', 'Group II']
      },
      settings: {
        theme: 'light',
        wakeTime: '06:00',
        sleepTime: '23:00',
        breakfastTime: '07:00',
        breakfastMin: 30,
        lunchTime: '13:00',
        lunchMin: 60,
        dinnerTime: '20:00',
        dinnerMin: 45,
        leisureTime: '21:00',
        leisureMin: 60,
        breakMin: 15,
        blockMin: 60
      },
      progress: {},   // topicId -> { status, confidence, note, completedAt, updatedAt }
      plan: {},       // topicId -> { estimateMin, classDone, notesDone, notesReviewed, portionDone, dates, classNote }
      tasks: [],      // { id, title, paperId, topicId, date, time, minutes, type, priority, status, note, completedAt }
      sessions: [],   // { id, paperId, topicId, date, minutes, note, source }
      mocks: [],      // { id, date, paperId, title, score, max, correct, wrong, skipped, note }
      customTopics: [],  // user-added topics
      hiddenTopics: [],  // built-in topics removed from the plan
      timetable: {},     // date -> full-day array of scheduled slots
      ttScope: '',       // 'all' | 'Group I' | 'Group II'
      ttDays: 0,
      ttMeta: {},
      createdAt: new Date().toISOString()
    };
  }

  global.CA_DATA = { SYLLABUS: SYLLABUS, STATUS: STATUS, REVISION_OFFSETS: REVISION_OFFSETS, defaultState: defaultState };
})(window);
