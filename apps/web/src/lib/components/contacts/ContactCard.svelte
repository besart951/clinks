<script lang="ts">
	import type { Snippet } from 'svelte';
	import AccordionSection, { type SectionSpec } from '#lib/components/kit/AccordionSection.svelte';
	import User from '@lucide/svelte/icons/user';
	import Phone from '@lucide/svelte/icons/phone';
	import Tag from '@lucide/svelte/icons/tag';
	import Link from '@lucide/svelte/icons/link';
	import Briefcase from '@lucide/svelte/icons/briefcase';
	import Notebook from '@lucide/svelte/icons/notebook';
	import FileText from '@lucide/svelte/icons/file-text';
	import MessageSquare from '@lucide/svelte/icons/message-square';
	import Clock from '@lucide/svelte/icons/clock';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import Wallet from '@lucide/svelte/icons/wallet';
	import Calendar from '@lucide/svelte/icons/calendar';
	import Mail from '@lucide/svelte/icons/mail';
	import ListTodo from '@lucide/svelte/icons/list-todo';
	import Folder from '@lucide/svelte/icons/folder';
	let { section, tools, children }: { section: SectionSpec; tools?: Snippet; children: Snippet } = $props();
	const icons: Record<string, typeof User> = {
		'contact.master': User,
		'contact.points': Phone,
		'contact.labels': Tag,
		'contact.links': Link,
		'contact.employments': Briefcase,
		'contact.employee': Briefcase,
		'contact.notes': Notebook,
		'contact.documents': Folder,
		'contact.comments': MessageSquare,
		'contact.history': Clock,
		'contact.insurance': ShieldCheck,
		'contact.finance': Wallet,
		'contact.appointments': Calendar,
		'contact.invoices': Wallet,
		'contact.tasks': ListTodo,
		'contact.mails': Mail,
		'contact.reminders': Mail,
		'contact.newsletter': Mail,
		'contact.referrer': User,
	};
</script>

<AccordionSection section={{ ...section, icon: icons[section.id] ?? FileText }} {tools} {children} />
