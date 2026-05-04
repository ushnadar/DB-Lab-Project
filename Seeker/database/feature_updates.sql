use project;
go

alter table items alter column image_url varchar(max);
go

declare @item_constraint_name sysname;

select @item_constraint_name = cc.name
from sys.check_constraints cc
join sys.columns c
  on c.object_id = cc.parent_object_id
where cc.parent_object_id = object_id('items')
  and c.name = 'status'
  and cc.definition like '%status%';

if @item_constraint_name is not null
begin
    exec('alter table items drop constraint ' + quotename(@item_constraint_name));
end
go

alter table items add constraint chk_item_status
check (status in ('pending', 'approved', 'rejected', 'claimed', 'resolved', 'returned', 'archived'));
go

alter table claims alter column proof_image varchar(max);
go

if col_length('claims', 'proof_document') is null
begin
    alter table claims add proof_document varchar(max) null;
end
go

if col_length('claims', 'proof_document_name') is null
begin
    alter table claims add proof_document_name varchar(255) null;
end
go

declare @constraint_name sysname;

select @constraint_name = cc.name
from sys.check_constraints cc
join sys.columns c
  on c.object_id = cc.parent_object_id
where cc.parent_object_id = object_id('claims')
  and c.name = 'claim_status'
  and cc.definition like '%claim_status%';

if @constraint_name is not null
begin
    exec('alter table claims drop constraint ' + quotename(@constraint_name));
end
go

alter table claims add constraint chk_claim_status
check (claim_status in ('pending', 'verified', 'approved', 'rejected'));
go
