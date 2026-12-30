import { useParams } from 'react-router';
import { Page } from '../ui/page';

export default function CaseDetails() {
  const { caseId = '' } = useParams();
  return <Page title={caseId} lead="The case and its history will be shown here." />;
}
