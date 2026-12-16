-- Portfolio project types: drop "commercial" (อาคารพาณิชย์), add Solar Farm and Solar Floating.
-- Existing "commercial" projects become "other" (อื่น ๆ).
alter table public.portfolio_projects drop constraint if exists portfolio_projects_project_type_check;
update public.portfolio_projects set project_type = 'other' where project_type = 'commercial';
alter table public.portfolio_projects
  add constraint portfolio_projects_project_type_check
  check (project_type in ('residential', 'factory', 'solar_farm', 'solar_floating', 'other'));
