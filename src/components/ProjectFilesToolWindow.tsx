import { ProjectBrowser, type ProjectBrowserProps } from "./ProjectBrowser";

export type ProjectFilesToolWindowProps = ProjectBrowserProps;

export function ProjectFilesToolWindow(props: ProjectFilesToolWindowProps) {
  return <ProjectBrowser {...props} />;
}
