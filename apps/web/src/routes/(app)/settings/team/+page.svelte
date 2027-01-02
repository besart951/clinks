<script lang="ts">
	import { onMount } from 'svelte';
	import UserPlus from '@lucide/svelte/icons/user-plus';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import MailOpen from '@lucide/svelte/icons/mail-open';
	import * as Card from '@clinks/ui/components/ui/card';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import * as Table from '@clinks/ui/components/ui/table';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import ReadonlyValue from '#lib/components/common/ReadonlyValue.svelte';
	import InlineCell from '#lib/components/kit/InlineCell.svelte';
	import TargetTimeValue from '#lib/components/time/TargetTimeValue.svelte';
	import { TargetTimes } from '#lib/features/time/target-times.svelte';
	import { fieldMode } from '@clinks/domain/field-mode';
	import SearchInput from '#lib/components/common/SearchInput.svelte';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import PersonAvatar from '#lib/components/common/PersonAvatar.svelte';
	import ModuleGate from '#lib/components/common/ModuleGate.svelte';
	import { TeamModel } from '#lib/features/settings/team.svelte';
	import { isSpitexFocused } from '#lib/features/shell/focused-spitex';
	import TeamSecurity from '#lib/components/settings/TeamSecurity.svelte';
	import ConfirmDialog from '#lib/components/common/ConfirmDialog.svelte';
	import { type ConfirmRequest } from '#lib/state/confirmation';
	import DeactivateMemberDialog from '#lib/components/settings/DeactivateMemberDialog.svelte';
	import MemberAccess from '#lib/components/settings/MemberAccess.svelte';
	import TeamHistory from '#lib/components/settings/TeamHistory.svelte';
	import type { Member } from '#lib/data/account';
	import { planFor } from '@clinks/domain/plans';
	import type { RoleId } from '@clinks/domain/ids';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	// The settings panel can take a second column beside the sidebar. Keep one editor per value.
	const workspace = useWorkspace();
	const focused = $derived(isSpitexFocused(workspace.session));
	let listWidth = $state(0);
	const roleColumn = $derived(listWidth >= 448);
	const jobColumn = $derived(listWidth >= 640);
	const targetColumn = $derived(!focused && listWidth >= 860);
	const accessColumn = $derived(listWidth >= 720);
	let pending: HTMLHeadingElement;
	const model = new TeamModel(workspace);
	const targets = new TargetTimes(workspace);
	// The page is for whoever manages the team; the API checks the right again on every change.
	const jobTitleMode = $derived(fieldMode(workspace.session, 'team.manage'));
	const fullName = (member: Member) => `${member.user.firstName} ${member.user.lastName}`.trim();
	let inviteOpen = $state(false);
	let leaving = $state<Member | null>(null);
	let confirm = $state<ConfirmRequest | null>(null);
	onMount(() => {
		const stop = model.resource.connect();
		const stopContext = model.context.connect();
		const stopTargets = targets.resource.connect();
		const stopShortcut = workspace.shortcuts.registerNewAction(() => (inviteOpen = true));
		return () => {
			stop();
			stopContext();
			stopTargets();
			stopShortcut();
		};
	});
	const seats = $derived(planFor(workspace.session.tenant?.plan ?? 'starter').includedSeats);

	function askSignOut(member: Member) {
		const name = `${member.user.firstName} ${member.user.lastName}`;
		confirm = {
			title: workspace.t('ui.ws.team.sign_out_title', { name }),
			description: workspace.t('ui.ws.team.sign_out_text', { name }),
			confirmLabel: workspace.t('ui.ws.team.sign_out'),
			destructive: true,
			onConfirm: async () => {
				await model.signOut(member.membership.id);
			},
		};
	}

	async function invite(event: SubmitEvent) {
		event.preventDefault();
		if (await model.invite()) inviteOpen = false;
	}
</script>

<svelte:head><title>{workspace.t('ui.ws.settings.team')} · CLinks</title></svelte:head>

<ModuleGate permission="team.manage">
	<PageHeader title={workspace.t('ui.ws.settings.team')} about={workspace.t('ui.ws.team.text')}>
		{#snippet actions()}<Button onclick={() => (inviteOpen = true)} aria-keyshortcuts="N">
				<UserPlus class="size-4" />{workspace.t('ui.invite_user')}
			</Button>{/snippet}
	</PageHeader>
	{#if !focused && workspace.session.can('settings.manage')}<TeamSecurity />{/if}
	<AsyncView resource={model.resource}>
		{#snippet children({ invitations, roles })}
			{@const active = (model.resource.data?.members ?? []).filter(
				(member) => member.membership.status === 'active',
			).length}
			<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
				<p class="text-muted-foreground text-sm">
					{workspace.t('ui.ws.team.seats', { used: active, total: seats })}
				</p>
				<Button variant="outline" size="sm" class="touch-target" onclick={() => pending.focus()}>
					<MailOpen class="size-4" />{workspace.t('ui.ws.team.pending')}
					<span class="bg-muted rounded px-1.5 tabular-nums">{invitations.length}</span>
				</Button>
			</div>
			<SearchInput bind:value={model.search} label={workspace.t('ui.ws.team.search')} class="mb-3 w-full sm:w-72" />
			<div bind:clientWidth={listWidth} class="mobile-panel mb-6 rounded-xl border">
				<Table.Root class="table-fixed">
					<Table.Header>
						<Table.Row>
							<Table.Head scope="col">{workspace.t('ui.ws.contacts.name')}</Table.Head>
							{#if jobColumn}<Table.Head scope="col" class="w-40">
									{workspace.t('ui.ws.team.job_title')}
								</Table.Head>{/if}
							{#if roleColumn}<Table.Head scope="col" class="w-44">{workspace.t('ui.role')}</Table.Head>{/if}
							{#if targetColumn}<Table.Head scope="col" class="w-36">
									{workspace.t('ui.ws.target.column')}
								</Table.Head>{/if}
							{#if accessColumn}<Table.Head scope="col" class="w-40">
									{workspace.t('ui.ws.team.last_sign_in')}
								</Table.Head>{/if}
							<Table.Head scope="col" class="w-11 max-md:w-12">
								<span class="sr-only">{workspace.t('ui.action')}</span>
							</Table.Head>
						</Table.Row>
					</Table.Header>
					<Table.Body>
						{#each model.members as member (member.membership.id)}
							{@const isMe = member.user.id === workspace.session.user?.id}
							{@const roleAccess = model.roleAccess(member)}
							{#snippet memberRole()}
								{#if roleAccess.mode === 'edit'}<Choice
										field={{ class: 'touch-target w-40 max-w-full', size: 'sm', label: workspace.t('ui.role') }}
										value={member.role.id}
										options={model
											.assignableRoles(member.role.id)
											.map((role) => ({ value: role.id, label: role.name }))}
										onchange={(value) => model.changeRole(member.membership.id, value as RoleId)}
									/>{:else}<ReadonlyValue value={member.role.name} reason={roleAccess.reason} />{/if}
							{/snippet}
							{#snippet memberJob()}
								<InlineCell
									cell={{
										value: member.membership.jobTitle,
										label: workspace.t('ui.ws.team.job_title_of', { name: fullName(member) }),
										mode: jobTitleMode,
										maxlength: 120,
									}}
									onsave={(value) => model.setJobTitle(member.membership.id, value)}
								/>
							{/snippet}
							{#snippet memberTarget()}
								{@const target = targets.of({ id: member.user.id, name: fullName(member) })}
								<TargetTimeValue
									{target}
									access={targets.access(target, 'all')}
									onsave={(minutes, from) => targets.save(target, minutes, from)}
								/>
							{/snippet}
							{#snippet roleAndHours()}
								<div class="grid min-w-0 grid-cols-1 justify-items-start gap-1 text-xs">
									{@render memberRole()}
									{#if !focused && !targetColumn}{@render memberTarget()}{/if}
								</div>
							{/snippet}
							<Table.Row class={member.membership.status === 'inactive' ? 'opacity-60' : ''}>
								<Table.Cell class="whitespace-normal wrap-anywhere">
									<div class="flex min-w-0 items-center gap-2 max-md:items-start max-md:[&>:first-child]:mt-2">
										<PersonAvatar
											person={{
												name: `${member.user.firstName} ${member.user.lastName}`,
												avatarColor: member.user.avatarColor,
												avatarDataUrl: member.user.avatarDataUrl,
											}}
											size="sm"
										/>
										<div class="min-w-0">
											<div class="max-md:relative max-md:grid max-md:min-h-11 max-md:content-center">
												<p class="font-medium">
													<a
														class="hover:underline max-md:after:absolute max-md:after:inset-0"
														href={href(`/team/${member.user.id}`)}
													>
														{member.user.firstName}
														{member.user.lastName}
													</a>{#if isMe}
														<span class="text-muted-foreground ms-1 text-xs">
															({workspace.t('ui.ws.team.you')})
														</span>{/if}
												</p>
												<p class="text-muted-foreground text-xs wrap-anywhere">{member.user.email}</p>
											</div>
											{#if member.membership.status !== 'active'}<StatusBadge
													tone="warning"
													label={workspace.t(`ui.ws.team.status_${member.membership.status}`)}
												/>{/if}
											{#if !jobColumn}
												<div class="-ms-1.5 grid min-w-0 grid-cols-1 justify-items-start">
													{@render memberJob()}
												</div>
											{/if}
											{#if !roleColumn}<div class="mt-1" data-mobile-role>{@render roleAndHours()}</div>{/if}
										</div>
									</div>
								</Table.Cell>
								{#if jobColumn}<Table.Cell>{@render memberJob()}</Table.Cell>{/if}
								{#if roleColumn}<Table.Cell>{@render roleAndHours()}</Table.Cell>{/if}
								{#if targetColumn}<Table.Cell class="text-xs">{@render memberTarget()}</Table.Cell>{/if}
								{#if accessColumn}<Table.Cell class="text-sm whitespace-normal wrap-anywhere">
										{#if member.access}<MemberAccess access={member.access} />{/if}
									</Table.Cell>{/if}
								<Table.Cell class="max-md:ps-0 max-md:pe-1 max-md:align-top">
									<DropdownMenu.Root>
										<DropdownMenu.Trigger>
											{#snippet child({ props })}<Button
													{...props}
													variant="ghost"
													size="icon-xs"
													class="touch-target"
													aria-label={workspace.t('ui.ws.more_actions')}
												>
													<Ellipsis class="size-4" />
												</Button>{/snippet}
										</DropdownMenu.Trigger>
										<DropdownMenu.Content align="end" class="min-w-52">
											{#if !accessColumn && member.access}
												<DropdownMenu.Label class="max-w-64 text-xs font-normal wrap-anywhere">
													<span class="text-muted-foreground">{workspace.t('ui.ws.team.last_sign_in')}</span>
													<MemberAccess access={member.access} />
												</DropdownMenu.Label>
												{#if !isMe}<DropdownMenu.Separator />{/if}
											{/if}
											{#if member.membership.status === 'active'}
												<!-- One's own row: no signing out or deactivating oneself from here. -->
												{#if !isMe}<DropdownMenu.Item onclick={() => askSignOut(member)}>
														{workspace.t('ui.ws.team.sign_out')}
													</DropdownMenu.Item>
													<DropdownMenu.Separator />
													<DropdownMenu.Item variant="destructive" onclick={() => (leaving = member)}>
														{workspace.t('ui.ws.team.deactivate')}
													</DropdownMenu.Item>{/if}
											{:else}
												<DropdownMenu.Item onclick={() => model.reactivate(member.membership.id)}>
													{workspace.t('ui.ws.team.reactivate')}
												</DropdownMenu.Item>
											{/if}
										</DropdownMenu.Content>
									</DropdownMenu.Root>
								</Table.Cell>
							</Table.Row>
						{/each}
					</Table.Body>
				</Table.Root>
			</div>
			{#if !focused}<TeamHistory {model} />{/if}
			<Card.Root>
				<Card.Header>
					<h2
						tabindex="-1"
						bind:this={pending}
						class="scroll-mt-20 rounded text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring"
					>
						{workspace.t('ui.ws.team.pending')} · {invitations.length}
					</h2>
					<Card.Description>
						{workspace.t('ui.ws.team.pending_text')}
					</Card.Description>
				</Card.Header>
				<Card.Content>
					<ul class="divide-y">
						{#each invitations as invitation (invitation.id)}
							<li class="flex flex-wrap items-center gap-3 py-2 text-sm max-md:[&>button]:min-h-11">
								<span class="min-w-0 flex-[1_1_14rem] font-medium wrap-anywhere">{invitation.email}</span>
								<span class="text-muted-foreground">{roles.find((role) => role.id === invitation.roleId)?.name}</span>
								<span class="text-muted-foreground text-xs">
									{workspace.t('ui.ws.team.expires', { date: workspace.i18n.date(invitation.expiresAt) })}
								</span>
								{#if workspace.demo}<Button
										variant="ghost"
										size="sm"
										href={href(`/invitation/${invitation.id}`)}
										target="_blank"
									>
										<MailOpen class="size-4" />{workspace.t('ui.ws.team.open_link')}
									</Button>{/if}
								<Button variant="ghost" size="sm" onclick={() => model.resend(invitation.id)}>
									{workspace.t('ui.ws.team.resend')}
								</Button>
								<Button variant="ghost" size="sm" class="text-destructive" onclick={() => model.revoke(invitation.id)}>
									{workspace.t('ui.ws.team.revoke')}
								</Button>
							</li>
						{:else}<li class="text-muted-foreground py-2 text-sm">{workspace.t('ui.ws.team.no_pending')}</li>{/each}
					</ul>
				</Card.Content>
			</Card.Root>
		{/snippet}
	</AsyncView>
</ModuleGate>

<DeactivateMemberDialog {model} bind:member={leaving} />
<ConfirmDialog bind:request={confirm} />

<Dialog.Root bind:open={inviteOpen}>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>{workspace.t('ui.invite_user')}</Dialog.Title><Dialog.Description>
				{workspace.t('ui.invite_user_description')}
			</Dialog.Description>
		</Dialog.Header>
		<form id="invite-form" class="space-y-3" onsubmit={invite} novalidate>
			<FormField id="inv-email" label={workspace.t('ui.email')} feedback={{ error: model.fields.email }}>
				<Input id="inv-email" type="email" bind:value={model.inviteEmail} aria-invalid={!!model.fields.email} />
			</FormField>
			<FormField id="inv-role" label={workspace.t('ui.role')}>
				<Choice
					field={{
						searchable: true,
						id: 'inv-role',
						placeholder: model.defaultInviteRole?.name,
					}}
					bind:value={model.inviteRole}
					options={model.assignableRoles().map((role) => ({ value: role.id, label: role.name }))}
				/>
			</FormField>
		</form>
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (inviteOpen = false)}>{workspace.t('ui.ws.cancel')}</Button><Button
				type="submit"
				form="invite-form"
				disabled={model.busy}
			>
				{workspace.t('ui.send_invitation')}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
