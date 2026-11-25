# Week Estimation & Prioritization Plan
## Talent Acquisition AI - Not Started Tasks

**Date**: January 26, 2026
**Planning Horizon**: This Week (5 working days)
**Total Tasks**: 4 tasks in "Not Started" status

---

## Executive Summary

### This Week Deliverables (Recommended)
✅ **Privacy Checkbox** (Legal compliance) - 1 day
✅ **Salary Logic Modification** (Business logic improvement) - 1.5 days
🚧 **Video Collection Foundation** (Infrastructure setup) - 2.5 days

### Next Week Continuation
🎯 **Video Collection Completion** (Components + Integration) - 1.5 days
🎯 **Video Dashboard Display** (Admin UI) - 1 day

### Total Effort Summary
- **Completed This Week**: 2 features shipped + 1 foundation ready
- **Carry Over**: 1.5 days video work
- **Week Productivity**: 5 days planned / 5 days available = 100% utilization

---

## Task Breakdown & Estimates

### Task 1: Include Data Privacy Checkbox ⚡ URGENT
**Notion**: https://www.notion.so/2f446489273680a69d57c5d4f4f1fe97

**Description**: Add mandatory data privacy disclosure checkbox to application form with database logging.

**Requirements**:
- Checkbox with disclosure text (GDPR compliance)
- Record: disclosure_text, user_id, acceptance_date
- Client + server validation (required field)
- Database storage for audit trail

**Estimate**: **1 day (8 hours)** with 90% confidence

**Breakdown**:
| Sub-task | Hours |
|----------|-------|
| Database migration (privacy_acceptance) | 1h |
| Add checkbox component to form | 1h |
| Validation logic (client + server) | 1h |
| Store acceptance record in API | 1h |
| Testing (form submission + validation) | 1h |
| Documentation update | 0.5h |
| **Buffer for unknowns** | 2.5h |
| **Total** | **8h** |

**Complexity**: LOW ⚪
**Risk**: LOW - Standard compliance implementation
**Business Value**: 10/10 - CRITICAL for legal compliance
**Dependencies**: None (independent work)
**Priority**: **P0 - MUST DO THIS WEEK**

**Why P0?**
- Legal requirement (GDPR, data protection)
- Blocks ALL application submissions without it
- Low effort, immediate critical value
- No technical risks or dependencies

---

### Task 2: Modify Salary Range Computation Logic 🎯 HIGH VALUE
**Notion**: https://www.notion.so/2f4464892736809c8e6cfc8d49c56c89

**Description**: Separate salary fit into dedicated boolean field, remove auto-reject logic from fit score.

**User Story**:
> As a recruitment system administrator, I want salary range computation to output a separate boolean field (TRUE/FALSE) and the fit score to reflect actual candidate fit without auto-reject logic, so I can clearly distinguish between salary mismatches and genuine poor fits.

**Acceptance Criteria**:
- Salary computation outputs as boolean (TRUE/FALSE) in dedicated field
- Fit field displays real fit score without auto-reject rules
- Both fields independently accessible for reporting

**Estimate**: **1.5 days (12 hours)** with 80% confidence

**Breakdown**:
| Sub-task | Hours |
|----------|-------|
| Database migration (add salary_fit boolean) | 1h |
| Modify ranking algorithm logic | 3h |
| Update `/api/rank-application` endpoint | 2h |
| Update dashboard to display both fields | 1h |
| Testing (critical business logic) | 2h |
| Regression testing (existing rankings) | 1h |
| Documentation | 0.5h |
| **Buffer** | 1.5h |
| **Total** | **12h** |

**Complexity**: MEDIUM 🟡
**Risk**: MEDIUM - Business logic change requires careful testing
**Business Value**: 8/10 - Improves evaluation accuracy
**Dependencies**: None (independent work)
**Priority**: **P1 - HIGH PRIORITY THIS WEEK**

**Why P1?**
- High business value (better hiring decisions)
- Independent work, no dependencies
- Moderate effort with contained scope
- Improves existing core feature

**Technical Considerations**:
- Existing ranking logic in `/api/rank-application` or similar
- Need to preserve historical rankings (migration strategy)
- Update TypeScript types for new field
- Ensure backward compatibility if needed

---

### Task 3: Implement Video Collection & Analysis 🚀 STRATEGIC
**Notion**: https://www.notion.so/2f446489273680e58313dd94fb5f180a

**Description**: Collect mandatory video interviews from applicants during form submission and automatically analyze them using AI video talent analyzer.

**User Story**:
> As a Hiring Manager, I want to collect video interviews and have them scored at the moment the applicant completes the signup form, so I can have form responses, video answers, and video evaluations available immediately.

**External Integration**:
- API: `https://video-talent-analyzer-576128889024.us-central1.run.app/analyze`
- Input: Video media file URL
- Output: Evaluation data (scores, transcript, assessment)

**Estimate**: **3-4 days (24-32 hours)** with 70% confidence

**Breakdown**:
| Phase | Sub-tasks | Hours |
|-------|-----------|-------|
| **Phase 1: Foundation** | Database schema, TypeScript types | 2h |
| | Supabase Storage setup (bucket, policies) | 2h |
| **Phase 2: Frontend** | VideoRecorder component (MediaRecorder API) | 6h |
| | Browser compatibility, permissions | 2h |
| **Phase 3: Backend** | Upload API endpoint | 2h |
| | Video analysis API integration | 3h |
| **Phase 4: Integration** | Form flow modification (multi-step) | 4h |
| | Error handling (upload, analysis) | 2h |
| **Phase 5: Testing** | Cross-browser testing | 2h |
| | End-to-end flow testing | 2h |
| **Documentation** | CLAUDE.md updates, user instructions | 1h |
| **Buffer for unknowns** | External API issues, browser compat | 8h |
| **Total** | | **32h** |

**Complexity**: HIGH 🔴
**Risk**: HIGH - External API dependency, new infrastructure, browser APIs
**Business Value**: 9/10 - High-value feature, competitive advantage
**Dependencies**: None, but Task 2 (Video Dashboard) depends on this
**Priority**: **P2 - STRATEGIC INVESTMENT (Start this week, finish next)**

**Why P2?**
- Highest technical complexity
- Can span across 2 weeks without blocking others
- Better to deliver quality than rush
- Foundation work (DB, storage, types) can complete this week
- Component work (React, integration) can finish next week

**Technical Considerations**:
- MediaRecorder API (Chrome 60+, Firefox 54+, Safari 14+)
- Supabase Storage bucket (50MB limit, webm format)
- Async video analysis (don't block form submission)
- Error handling: upload failures, analysis timeouts, browser incompatibility
- Multi-step form UX: Fields → Video → Review → Submit

**Risk Mitigation**:
- External API timeout: 60s timeout with retry logic
- Large files: Browser compression, file size validation
- Browser incompatibility: Feature detection, clear error messages
- Analysis failures: Store application without analysis, manual review fallback

---

### Task 4: Add Video Score & Video Link Columns 📊 DEPENDENT
**Notion**: https://www.notion.so/2f446489273680b6b775c6caf5959cee

**Description**: Display video analysis data and video player in applications dashboard.

**Requirements** (inferred, minimal task description):
- Video player component in dashboard
- Display analysis scores (communication, professionalism, confidence, overall)
- Video link column in applications table
- Video score column or score breakdown

**Estimate**: **1 day (8 hours)** with 85% confidence

**Breakdown**:
| Sub-task | Hours |
|----------|-------|
| Add video player component | 2h |
| Display analysis scores (grid/table) | 2h |
| UI polish and responsive design | 1h |
| Testing | 1h |
| **Buffer** | 2h |
| **Total** | **8h** |

**Complexity**: LOW ⚪
**Risk**: LOW - Straightforward UI enhancement
**Business Value**: 7/10 - Enables visibility of video analysis value
**Dependencies**: **BLOCKED by Task 3** (needs video_url and video_analysis data)
**Priority**: **P3 - NEXT WEEK (After Task 3 completes)**

**Why P3?**
- Depends on Task 3 database structure and data
- Low effort, can wait until infrastructure is ready
- No urgency compared to P0/P1 tasks

---

## Recommended Priority Order

### Priority Framework
Based on **Urgency × Value ÷ Effort × Risk**

| Task | Urgency | Value | Effort | Risk | Score | Priority |
|------|---------|-------|--------|------|-------|----------|
| Privacy Checkbox | CRITICAL | 10/10 | 1d | LOW | 10.0 | **P0** |
| Salary Logic | HIGH | 8/10 | 1.5d | MED | 5.3 | **P1** |
| Video Collection | MEDIUM | 9/10 | 3.5d | HIGH | 2.6 | **P2** |
| Video Dashboard | LOW | 7/10 | 1d | LOW | 7.0 | **P3** |

**Adjusted for Dependencies**: P3 (Video Dashboard) must follow P2 (Video Collection)

---

## This Week Plan (Recommended: Scenario A - Risk-Averse)

### Day-by-Day Breakdown

**Monday (Day 1)**: Privacy Checkbox ✅
- Morning: Database migration, checkbox component
- Afternoon: Validation logic, testing
- **Deliverable**: Privacy compliance feature shipped to production

**Tuesday (Day 2)**: Salary Logic - Part 1 🎯
- Morning: Database migration, analyze existing ranking logic
- Afternoon: Modify ranking algorithm, update API endpoint
- **Checkpoint**: Core logic changes complete

**Wednesday AM (Day 3)**: Salary Logic - Part 2 ✅
- Morning: Dashboard updates, comprehensive testing
- Noon: Deploy to production
- **Deliverable**: Improved salary evaluation feature shipped

**Wednesday PM - Friday (Days 3-5)**: Video Collection - Foundation 🚧
- Wednesday PM: Database schema, TypeScript types, Supabase Storage setup
- Thursday: VideoRecorder component (MediaRecorder API, UI controls)
- Friday: Upload API endpoint, initial analysis integration
- **Deliverable**: Video infrastructure foundation ready

### Next Week Continuation

**Monday-Tuesday (Next Week)**: Video Collection - Completion 🚀
- Form flow integration, multi-step UX
- Error handling, browser compatibility
- End-to-end testing
- **Deliverable**: Video collection feature shipped to production

**Wednesday (Next Week)**: Video Dashboard Display 📊
- Video player component
- Analysis scores display
- **Deliverable**: Complete video feature set shipped

---

## Alternative Scenarios

### Scenario B: High-Value Focus (Aggressive)
**Week 1**: Privacy (1d) + Video Full Implementation (4d)
**Week 2**: Salary (1.5d) + Video Dashboard (1d)

**Pros**: Highest-value feature prioritized
**Cons**: Higher risk, video may slip into next week
**Recommendation**: ❌ Not recommended - too aggressive for complex feature

### Scenario C: Quick Wins First (Momentum)
**Week 1**: Privacy (1d) + Salary (1.5d) + Documentation/Polish (2.5d)
**Week 2**: Video Implementation (full focus)

**Pros**: Multiple completions, team morale boost
**Cons**: Defers complex work, no video progress
**Recommendation**: ⚠️ Consider if team needs momentum boost

### Scenario A: Risk-Averse (RECOMMENDED)
**Week 1**: Privacy (1d) + Salary (1.5d) + Video Foundation (2.5d)
**Week 2**: Video Completion (1.5d) + Video Dashboard (1d)

**Pros**:
- 2 features shipped this week
- Video foundation ready for next week
- Low risk, guaranteed completions
- Balanced workload

**Cons**: Video not complete this week
**Recommendation**: ✅ **BEST CHOICE** - stable delivery with progress on all fronts

---

## Risk Assessment

### Technical Risks

**Video Collection (Task 3)**:
- 🔴 **HIGH**: External video analysis API dependency
  - Mitigation: 60s timeout, retry logic, manual review fallback
- 🟡 **MEDIUM**: Browser compatibility (MediaRecorder API)
  - Mitigation: Feature detection, clear error messages, supported browsers list
- 🟡 **MEDIUM**: Large file uploads (50MB videos)
  - Mitigation: Browser compression, file size validation, progress indicators
- 🟢 **LOW**: Supabase Storage configuration
  - Mitigation: Well-documented, standard setup

**Salary Logic (Task 2)**:
- 🟡 **MEDIUM**: Business logic regression
  - Mitigation: Comprehensive testing, regression test suite
- 🟢 **LOW**: Database migration
  - Mitigation: Standard column addition, no data migration needed

**Privacy Checkbox (Task 1)**:
- 🟢 **LOW**: All risks minimal
  - Mitigation: Standard form field implementation

### Business Risks

**Privacy Checkbox**:
- 🔴 **CRITICAL**: Applications blocked without this feature
  - Mitigation: Highest priority (P0), complete Monday

**Video Collection**:
- 🟡 **MEDIUM**: Stakeholder expectation management
  - Mitigation: Clear communication on 2-week delivery timeline

**Salary Logic**:
- 🟢 **LOW**: Improves existing feature, no new dependencies

---

## Success Metrics

### This Week Goals

**Completion Targets**:
- ✅ Privacy Checkbox: 100% deployed and functional by Monday EOD
- ✅ Salary Logic: 100% deployed and tested by Wednesday noon
- 🎯 Video Foundation: 80% infrastructure ready by Friday EOD

**Quality Gates**:
- All features tested across Chrome, Firefox, Safari (latest)
- Zero production errors in deployed features
- Database migrations successfully applied
- Documentation updated for all changes

**Business Metrics**:
- Privacy: 100% of applications include privacy acceptance
- Salary: Separate boolean field visible in dashboard
- Video: Storage bucket operational, types defined

### Next Week Goals

**Completion Targets**:
- 🚀 Video Collection: 100% deployed by Tuesday EOD
- 📊 Video Dashboard: 100% deployed by Wednesday EOD

**End State**:
- All 4 tasks moved to "Done" status in Notion
- Video analysis integrated and operational
- Hiring team can review video submissions
- Full audit trail for compliance

---

## Recommendations (PM/Tech Lead Perspective)

### ✅ DO THIS WEEK
1. **Ship Privacy Checkbox Monday** - Non-negotiable legal requirement
2. **Ship Salary Logic Wednesday** - High value, low dependency
3. **Build Video Foundation Wed-Fri** - De-risk complex feature

### ⚠️ MANAGE EXPECTATIONS
- Communicate video feature is **2-week delivery** (not 1 week)
- Set expectation: 2 complete features + 1 foundation this week
- Next week: Video completion + dashboard (full feature set)

### 🎯 SUCCESS CRITERIA
- **This Week**: Privacy ✅ + Salary ✅ + Video Foundation 🚧
- **Next Week**: Video Complete 🚀 + Dashboard ✅
- **Outcome**: All 4 tasks done in 2 weeks, stable delivery

### 📊 CAPACITY PLANNING
- **Available**: 5 days × 8 hours = 40 hours
- **Planned**: Privacy (8h) + Salary (12h) + Video (20h) = 40h
- **Utilization**: 100% (optimal)
- **Buffer**: Built into each task estimate

### 🚀 NEXT STEPS
1. Review and approve this plan with stakeholders
2. Update Notion tasks with estimates and priorities
3. Start Monday morning with Privacy Checkbox
4. Daily standups to track progress and adjust if needed
5. Friday review: Ship-or-adjust decision for weekend work

---

## Appendix: Detailed Workflow References

### Video Collection Implementation
See: `/Users/joshuadazas/coding/hire-desk/mvp/claudedocs/WORKFLOW-video-collection.md`
- Complete 10-phase implementation plan
- 60+ task checklist
- Technical specifications for all components
- Risk mitigation strategies

### Codebase Context
See: `/Users/joshuadazas/coding/hire-desk/mvp/CLAUDE.md`
- Next.js 16 architecture
- Supabase database schema
- Existing API endpoints
- Current form schema structure

---

## Sign-Off

**Prepared by**: Claude Code (AI PM/Tech Lead Analysis)
**Date**: January 26, 2026
**Confidence Level**: 80% (estimates based on systematic analysis)
**Recommendation**: Approve Scenario A (Risk-Averse) for stable weekly delivery

**Approval**: _____________________ (Stakeholder)
**Date**: _____________________
